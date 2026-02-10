const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { loadConfig } = require('../src/config/loader');
const { getWorkspacePath } = require('../src/utils/helpers');
const { initWorkspace } = require('../src/workspace/init');
const { createProvider } = require('../src/providers/factory');
const { MessageBus } = require('../src/bus/queue');
const { AgentLoop } = require('../src/agent/loop');
const { CronService } = require('../src/cron/service');
const { CronAddTool } = require('../src/agent/tools/cron');
const { HeartbeatService, HEARTBEAT_OK_TOKEN } = require('../src/heartbeat/service');
const { getSetting, setSetting } = require('./db');
const { listSkills, installBuiltinSkill, importSkill, openWorkspaceSkills } = require('./skills');

const STORE_NAME = 'deskbot-store.json';
const DESKBOT_SESSION = 'desktop:default';

const daemonMode = process.argv.includes('--daemon');
let mainWindow = null;
let runtime = null;
let cronService = null;
let heartbeatService = null;
let tray = null;
let isQuitting = false;

const PROVIDER_ORDER = [
  'openrouter',
  'openai',
  'anthropic',
  'doubao',
  'deepseek',
  'qwen',
  'glm',
  'zhipu',
  'groq',
  'vllm'
];

function resolveWebSearchApiKey(config) {
  const stored = getSetting('webSearchApiKey');
  if (typeof stored === 'string' && stored.trim()) {
    return stored.trim();
  }
  const fallback = config.tools?.web?.search?.apiKey || '';
  if (fallback) {
    setSetting('webSearchApiKey', fallback);
  }
  return fallback || null;
}

function storePath() {
  return path.join(app.getPath('userData'), STORE_NAME);
}

function loadStore() {
  try {
    const raw = fs.readFileSync(storePath(), 'utf-8');
    return JSON.parse(raw);
  } catch (_error) {
    return {
      settings: {
        persona: 'deskbot',
        accent: 'ember'
      }
    };
  }
}

function saveStore(store) {
  fs.writeFileSync(storePath(), JSON.stringify(store, null, 2));
}

function createMessage(role, text) {
  return {
    id: `${role}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    role,
    text,
    actions: [],
    createdAt: Date.now()
  };
}

function resolveStoredLlmSettings(config) {
  const stored = getSetting('llmSettings');
  if (stored && (stored.provider || stored.model || stored.apiKey)) {
    return {
      provider: stored.provider || 'openai',
      model: stored.model || config.agents.defaults.model,
      apiKey: stored.apiKey || '',
      apiBase: stored.apiBase || null
    };
  }

  let provider = 'openai';
  let apiKey = '';
  for (const name of PROVIDER_ORDER) {
    const key = config.providers?.[name]?.apiKey;
    if (key) {
      provider = name;
      apiKey = key;
      break;
    }
  }
  const apiBase = config.providers?.[provider]?.apiBase || null;
  const derived = {
    provider,
    model: config.agents.defaults.model,
    apiKey,
    apiBase
  };
  setSetting('llmSettings', derived);
  return derived;
}

function applyLlmSettingsToConfig(config, settings) {
  const provider = settings.provider || 'openai';
  const apiKey = settings.apiKey || '';

  const providers = { ...(config.providers || {}) };
  for (const key of Object.keys(providers)) {
    providers[key] = {
      ...(providers[key] || {}),
      apiKey: ''
    };
  }

  if (!providers[provider]) {
    providers[provider] = {};
  }

  providers[provider].apiKey = apiKey;
  if (settings.apiBase) {
    providers[provider].apiBase = settings.apiBase;
  }

  config.providers = providers;
  if (settings.model) {
    config.agents.defaults.model = settings.model;
  }

  return config;
}

function createWindow({ force = false } = {}) {
  if (daemonMode && !force) return;
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#f4efe6',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.on('close', (event) => {
    if (isQuitting || daemonMode) return;
    event.preventDefault();
    mainWindow.hide();
  });

  mainWindow.on('show', () => {
    updateTrayMenu();
  });

  mainWindow.on('hide', () => {
    updateTrayMenu();
  });
}

function sendToRenderer(type, message) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('deskbot.event', {
    type,
    message
  });
}

function getAutoLaunchSetting() {
  const stored = getSetting('autoLaunch');
  if (stored === null || typeof stored === 'undefined') {
    setSetting('autoLaunch', true);
    return true;
  }
  return Boolean(stored);
}

function applyAutoLaunch(enabledOverride) {
  const enabled = typeof enabledOverride === 'boolean' ? enabledOverride : getAutoLaunchSetting();
  app.setLoginItemSettings({
    openAtLogin: enabled,
    openAsHidden: true,
    args: ['--daemon']
  });
  return enabled;
}

function createTrayIcon() {
  const svg = `
    <svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect x="8" y="8" width="48" height="48" rx="12" fill="#111111"/>
      <circle cx="32" cy="32" r="12" fill="#ED6A5A"/>
    </svg>
  `;
  const image = nativeImage.createFromDataURL(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
  if (process.platform === 'darwin') {
    image.setTemplateImage(true);
  }
  return image;
}

function toggleMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  } else {
    createWindow({ force: true });
  }
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const isVisible = Boolean(mainWindow && mainWindow.isVisible());
  const autoLaunch = getAutoLaunchSetting();
  const menu = Menu.buildFromTemplate([
    {
      label: isVisible ? '隐藏窗口' : '显示窗口',
      click: () => toggleMainWindow()
    },
    { type: 'separator' },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: autoLaunch,
      click: (item) => {
        setSetting('autoLaunch', item.checked);
        applyAutoLaunch(item.checked);
        updateTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: '退出 Deskbot',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Deskbot');
  tray.on('click', toggleMainWindow);
  tray.on('double-click', toggleMainWindow);
  updateTrayMenu();
}

function pushAssistantMessage(text, sessionKey = DESKBOT_SESSION, agentOverride = null) {
  const agent = agentOverride || runtime?.agent;
  if (!agent) return;
  const session = agent.sessions.getOrCreate(sessionKey);
  session.addMessage('assistant', text);
  agent.sessions.save(session);

  sendToRenderer('push', createMessage('assistant', text));
}

async function ensureWorkspace(config) {
  let workspacePath = getSetting('workspacePath');

  if (workspacePath && fs.existsSync(workspacePath)) {
    initWorkspace(workspacePath);
    return workspacePath;
  }

  const choice = await dialog.showMessageBox({
    type: 'info',
    buttons: ['使用默认路径', '选择目录', '退出'],
    defaultId: 0,
    cancelId: 2,
    title: '初始化工作区',
    message: '需要先设置 Deskbot 工作区，用于保存记忆、技能与模板文件。'
  });

  if (choice.response === 2) {
    app.quit();
    return null;
  }

  if (choice.response === 1) {
    const picked = await dialog.showOpenDialog({
      title: '选择工作区目录',
      properties: ['openDirectory', 'createDirectory']
    });

    if (picked.canceled || !picked.filePaths.length) {
      app.quit();
      return null;
    }

    workspacePath = picked.filePaths[0];
  } else {
    workspacePath = getWorkspacePath(config.agents.defaults.workspace);
  }

  initWorkspace(workspacePath);
  setSetting('workspacePath', workspacePath);
  return workspacePath;
}

async function initRuntime() {
  const config = loadConfig();
  const storedSettings = resolveStoredLlmSettings(config);
  applyLlmSettingsToConfig(config, storedSettings);
  const webSearchApiKey = resolveWebSearchApiKey(config);
  const workspace = await ensureWorkspace(config);
  if (!workspace) return null;

  config.agents.defaults.workspace = workspace;

  const bus = new MessageBus();
  const { provider, info } = createProvider(config);
  if (!provider) {
    runtime = { config, providerInfo: null, agent: null, workspace };
    return runtime;
  }

  const agent = new AgentLoop({
    bus,
    provider,
    workspace,
    model: config.agents.defaults.model,
    maxIterations: config.agents.defaults.maxToolIterations,
    braveApiKey: webSearchApiKey,
    extraTools: [],
    onStatus: (payload) => {
      if (!payload) return;
      sendToRenderer('status', {
        id: `status-${Date.now()}`,
        role: 'assistant',
        text: payload.text || '处理中…',
        stage: payload.stage,
        sessionKey: payload.sessionKey || DESKBOT_SESSION
      });
    }
  });

  cronService = new CronService(path.join(app.getPath('userData'), 'cron', 'jobs.json'), async (job) => {
    const response = await agent.processDirect(job.payload.message, `cron:${job.id}`);
    const fallback = `提醒：${job.payload.message}`;
    const shouldFallback = !response || String(response).includes('Error calling LLM');
    const finalMessage = shouldFallback ? fallback : response;

    if (job.payload.deliver) {
      if (job.payload.channel === 'desktop') {
        pushAssistantMessage(finalMessage || '', DESKBOT_SESSION, agent);
      }
    }

    sendToRenderer('cron.updated', null);
    return response;
  });

  const cronTool = new CronAddTool(cronService, () => {
    sendToRenderer('cron.updated', null);
  });

  agent.tools.register(cronTool);

  heartbeatService = new HeartbeatService({
    workspace,
    onHeartbeat: async (prompt) => {
      const response = await agent.processDirect(prompt, 'heartbeat');
      const normalized = response ? response.toUpperCase().replace(/_/g, '') : '';
      const okToken = HEARTBEAT_OK_TOKEN.replace(/_/g, '');
      if (response && !normalized.includes(okToken)) {
        pushAssistantMessage(response || '', DESKBOT_SESSION, agent);
      }
      return response;
    },
    intervalS: 30 * 60,
    enabled: true
  });

  runtime = { config, providerInfo: info, agent, workspace };

  await cronService.start();
  await heartbeatService.start();

  return runtime;
}

function getSessionMessages(sessionKey) {
  if (!runtime?.agent) return [];
  const session = runtime.agent.sessions.getOrCreate(sessionKey);
  return session.messages.map((msg) => ({
    id: `msg-${msg.timestamp || Date.now()}`,
    role: msg.role,
    text: msg.content,
    actions: [],
    createdAt: Date.now()
  }));
}

ipcMain.handle('app.getState', () => {
  const store = loadStore();
  return {
    name: app.getName(),
    version: app.getVersion(),
    settings: store.settings,
    workspace: runtime?.workspace || null
  };
});

ipcMain.handle('app.setSettings', (_event, patch) => {
  const store = loadStore();
  store.settings = {
    ...store.settings,
    ...(patch || {})
  };
  saveStore(store);
  return store.settings;
});

ipcMain.handle('chat.history', () => {
  return getSessionMessages(DESKBOT_SESSION);
});

ipcMain.handle('chat.reset', () => {
  if (!runtime?.agent) return [];
  const session = runtime.agent.sessions.getOrCreate(DESKBOT_SESSION);
  session.clear();
  runtime.agent.sessions.save(session);
  return [];
});

ipcMain.handle('chat.send', async (_event, text) => {
  const input = (text || '').trim();
  if (!input) return { error: 'empty' };

  if (input.startsWith('/reset')) {
    const session = runtime.agent.sessions.getOrCreate(DESKBOT_SESSION);
    session.clear();
    runtime.agent.sessions.save(session);
    return { reset: true };
  }

  if (!runtime?.agent) {
    return { error: 'no_api_key', message: '请先在系统设置中配置可用的 API Key。' };
  }

  const response = await runtime.agent.processDirect(input, DESKBOT_SESSION);
  const assistantMessage = createMessage('assistant', response || '');

  return {
    assistant: assistantMessage
  };
});

ipcMain.handle('settings.get', () => {
  const config = loadConfig();
  const settings = resolveStoredLlmSettings(config);
  return {
    provider: settings.provider || 'openai',
    model: settings.model || config.agents.defaults.model,
    apiKey: settings.apiKey || '',
    webSearchApiKey: getSetting('webSearchApiKey') || ''
  };
});

ipcMain.handle('settings.update', async (_event, payload) => {
  const provider = typeof payload?.provider === 'string' ? payload.provider : 'openai';
  const model = typeof payload?.model === 'string' ? payload.model.trim() : '';
  const apiKey = typeof payload?.apiKey === 'string' ? payload.apiKey.trim() : '';
  const webSearchApiKey = typeof payload?.webSearchApiKey === 'string' ? payload.webSearchApiKey.trim() : '';

  setSetting('llmSettings', {
    provider,
    model: model || '',
    apiKey
  });
  setSetting('webSearchApiKey', webSearchApiKey);

  if (heartbeatService) heartbeatService.stop();
  if (cronService) cronService.stop();
  if (runtime?.agent) runtime.agent.stop();

  const initialized = await initRuntime();
  if (!initialized) {
    return { ok: false, error: '初始化失败，请检查配置。' };
  }

  return { ok: true };
});

ipcMain.handle('cron.list', () => {
  if (!cronService) return [];
  const now = Date.now();
  const jobs = cronService.listJobs({ includeDisabled: true });
  return jobs.map((job) => ({
    id: job.id,
    name: job.name,
    message: job.payload?.message || '',
    channel: job.payload?.channel || '',
    deliver: Boolean(job.payload?.deliver),
    enabled: Boolean(job.enabled),
    status: computeCronStatus(job, now),
    lastRunAtMs: job.state.lastRunAtMs,
    lastStatus: job.state.lastStatus,
    lastError: job.state.lastError,
    createdAtMs: job.createdAtMs,
    updatedAtMs: job.updatedAtMs,
    schedule: {
      kind: job.schedule.kind,
      atMs: job.schedule.atMs,
      everyMs: job.schedule.everyMs,
      expr: job.schedule.expr
    },
    nextRunAtMs: job.state.nextRunAtMs
  }));
});

ipcMain.handle('skills.list', () => {
  if (!runtime?.workspace) return { builtin: [], workspace: [] };
  return listSkills(runtime.workspace);
});

ipcMain.handle('skills.install', (_event, { name, overwrite = false } = {}) => {
  if (!runtime?.workspace) return { ok: false, error: 'workspace_missing' };
  return installBuiltinSkill(runtime.workspace, name, overwrite);
});

ipcMain.handle('skills.import', async () => {
  if (!runtime?.workspace) return { ok: false, error: 'workspace_missing' };
  return importSkill(runtime.workspace);
});

ipcMain.handle('skills.openWorkspace', () => {
  if (!runtime?.workspace) return null;
  return openWorkspaceSkills(runtime.workspace);
});

function computeCronStatus(job, now) {
  if (job.schedule.kind === 'at') {
    if (job.state.lastRunAtMs) {
      if (job.state.lastStatus === 'error') return 'failed';
      return 'completed';
    }
    if (job.state.nextRunAtMs && job.state.nextRunAtMs > now) {
      return 'pending';
    }
    return 'expired';
  }

  if (!job.enabled) return 'disabled';

  if (job.state.lastStatus === 'error') return 'failed';
  return 'scheduled';
}

app.whenReady().then(async () => {
  const initialized = await initRuntime();
  if (!initialized) {
    return;
  }
  applyAutoLaunch();
  createTray();
  createWindow();

  app.on('activate', () => {
    if (daemonMode) {
      return;
    }
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (heartbeatService) heartbeatService.stop();
  if (cronService) cronService.stop();
  if (runtime?.agent) runtime.agent.stop();
});

app.on('window-all-closed', () => {
  if (daemonMode) {
    return;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
