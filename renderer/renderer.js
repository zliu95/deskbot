const chat = document.getElementById('chat');
const empty = document.getElementById('empty');
const composer = document.getElementById('composer');
const input = document.getElementById('input');
const resetBtn = document.getElementById('reset');
const remindersEl = document.getElementById('reminders');
const refreshRemindersBtn = document.getElementById('refresh-reminders');
const openRemindersBtn = document.getElementById('open-reminders');
const reminderModal = document.getElementById('reminder-modal');
const reminderModalBody = document.getElementById('reminder-modal-body');
const closeRemindersBtn = document.getElementById('close-reminders');
const skillsEl = document.getElementById('skills');
const refreshSkillsBtn = document.getElementById('refresh-skills');
const openSkillsModalBtn = document.getElementById('open-skills-modal');
const skillsModal = document.getElementById('skills-modal');
const skillsModalList = document.getElementById('skills-modal-list');
const closeSkillsBtn = document.getElementById('close-skills');
const importSkillBtn = document.getElementById('import-skill');
const openSkillsBtn = document.getElementById('open-skills');
const openSettingsBtn = document.getElementById('open-settings');
const settingsModal = document.getElementById('settings-modal');
const closeSettingsBtn = document.getElementById('close-settings');
const settingsForm = document.getElementById('settings-form');
const settingsProvider = document.getElementById('settings-provider');
const settingsModel = document.getElementById('settings-model');
const settingsApiKey = document.getElementById('settings-api-key');
const settingsWebSearchKey = document.getElementById('settings-web-search-key');
const settingsCancelBtn = document.getElementById('settings-cancel');
let pendingStatusEl = null;

function setEmptyState() {
  const hasMessages = chat.querySelector('.message');
  empty.style.display = hasMessages ? 'none' : 'block';
}

function scrollToBottom() {
  chat.scrollTop = chat.scrollHeight;
}

function renderActions(actions, container) {
  if (!actions || actions.length === 0) return;
  const wrap = document.createElement('div');
  wrap.className = 'actions';
  actions.forEach((action) => {
    const btn = document.createElement('button');
    btn.className = 'action-pill';
    btn.textContent = action.label;
    btn.addEventListener('click', () => sendMessage(action.label));
    wrap.appendChild(btn);
  });
  container.appendChild(wrap);
}

function renderMessage(message) {
  const block = document.createElement('div');
  block.className = `message ${message.role}`;
  if (message.stage) {
    block.dataset.stage = message.stage;
  }

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = renderMarkdown(message.text || '');
  block.appendChild(bubble);

  renderActions(message.actions, block);
  chat.appendChild(block);

  setEmptyState();
  scrollToBottom();
  return block;
}

function renderError(text) {
  renderMessage({
    role: 'assistant',
    text: text || '发生错误，请稍后再试。',
    actions: []
  });
}

function renderMarkdown(raw) {
  if (!raw) return '';
  const codeBlocks = [];
  const inlineCodes = [];

  let text = raw.replace(/```([\s\S]*?)```/g, (_, code) => {
    codeBlocks.push(code);
    return `@@CODEBLOCK${codeBlocks.length - 1}@@`;
  });

  text = text.replace(/`([^`]+)`/g, (_, code) => {
    inlineCodes.push(code);
    return `@@INLINE${inlineCodes.length - 1}@@`;
  });

  text = escapeHtml(text);

  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__(.+?)__/g, '<strong>$1</strong>');
  text = text.replace(/(^|\s)_([^_]+?)_(?=\s|$)/g, '$1<em>$2</em>');
  text = text.replace(/(^|\s)\*([^*]+?)\*(?=\s|$)/g, '$1<em>$2</em>');
  text = text.replace(/^[-*]\s+/gm, '• ');

  text = text.replace(/\n/g, '<br>');

  inlineCodes.forEach((code, idx) => {
    const escaped = escapeHtml(code);
    text = text.replace(`@@INLINE${idx}@@`, `<code>${escaped}</code>`);
  });

  codeBlocks.forEach((code, idx) => {
    const escaped = escapeHtml(code);
    text = text.replace(`@@CODEBLOCK${idx}@@`, `<pre><code>${escaped}</code></pre>`);
  });

  return text;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadHistory() {
  const history = await window.deskbot.getHistory();
  history.forEach(renderMessage);
  setEmptyState();
  scrollToBottom();
}

async function loadReminders() {
  if (!remindersEl || !window.deskbot.getReminders) return;
  const jobs = await window.deskbot.getReminders();
  const filtered = jobs
    .filter((job) => job.deliver && job.channel === 'desktop')
    .sort((a, b) => (a.nextRunAtMs || Infinity) - (b.nextRunAtMs || Infinity))
    .slice(0, 6);

  remindersEl.innerHTML = '';

  if (!filtered.length) {
    const emptyNote = document.createElement('p');
    emptyNote.className = 'note';
    emptyNote.textContent = '暂无提醒';
    remindersEl.appendChild(emptyNote);
    return;
  }

  filtered.forEach((job) => {
    const item = document.createElement('div');
    item.className = 'reminder';

    const status = document.createElement('div');
    status.className = `reminder-status ${job.status || ''}`;
    status.textContent = formatStatus(job);

    const title = document.createElement('div');
    title.className = 'reminder-title';
    title.textContent = job.name || job.message || '提醒';

    const meta = document.createElement('div');
    meta.className = 'reminder-meta';
    meta.textContent = formatSchedule(job);

    item.appendChild(status);
    item.appendChild(title);
    item.appendChild(meta);
    remindersEl.appendChild(item);
  });
}

function formatSchedule(job) {
  const next = job.nextRunAtMs ? new Date(job.nextRunAtMs).toLocaleString() : '未安排';
  const last = job.lastRunAtMs ? new Date(job.lastRunAtMs).toLocaleString() : '暂无';
  if (job.schedule?.kind === 'every') {
    const seconds = Math.floor((job.schedule.everyMs || 0) / 1000);
    return `每 ${seconds}s · 下次 ${next} · 上次 ${last}`;
  }
  if (job.schedule?.kind === 'cron') {
    return `Cron: ${job.schedule.expr || ''} · 下次 ${next} · 上次 ${last}`;
  }
  return `单次 · ${next} · 上次 ${last}`;
}

function formatStatus(job) {
  if (job.status === 'completed') return '已完成';
  if (job.status === 'expired') return '已过期';
  if (job.status === 'failed') return '失败';
  if (job.status === 'disabled') return '已停用';
  if (job.status === 'pending') return '待执行';
  return '运行中';
}

async function openReminderModal() {
  if (!reminderModal || !reminderModalBody) return;
  const jobs = await window.deskbot.getReminders();
  reminderModalBody.innerHTML = '';

  if (!jobs.length) {
    const emptyNote = document.createElement('p');
    emptyNote.className = 'note';
    emptyNote.textContent = '暂无提醒';
    reminderModalBody.appendChild(emptyNote);
  } else {
    jobs.forEach((job) => {
      const item = document.createElement('div');
      item.className = 'reminder';

      const status = document.createElement('div');
      status.className = `reminder-status ${job.status || ''}`;
      status.textContent = formatStatus(job);

      const title = document.createElement('div');
      title.className = 'reminder-title';
      title.textContent = job.name || job.message || '提醒';

      const meta = document.createElement('div');
      meta.className = 'reminder-meta';
      meta.textContent = formatSchedule(job);

      const detail = document.createElement('div');
      detail.className = 'reminder-meta';
      detail.textContent = `上次状态: ${job.lastStatus || '无'}${job.lastError ? ` · 错误: ${job.lastError}` : ''}`;

      item.appendChild(status);
      item.appendChild(title);
      item.appendChild(meta);
      item.appendChild(detail);
      reminderModalBody.appendChild(item);
    });
  }

  reminderModal.classList.add('open');
  reminderModal.setAttribute('aria-hidden', 'false');
}

function closeReminderModal() {
  if (!reminderModal) return;
  reminderModal.classList.remove('open');
  reminderModal.setAttribute('aria-hidden', 'true');
}

async function loadSkills() {
  if (!skillsEl || !window.deskbot.getSkills) return;
  const data = await window.deskbot.getSkills();
  const workspace = data.workspace || [];

  skillsEl.innerHTML = '';

  if (!workspace.length) {
    const emptyNote = document.createElement('p');
    emptyNote.className = 'note';
    emptyNote.textContent = '暂无已安装技能';
    skillsEl.appendChild(emptyNote);
    return;
  }

  const section = document.createElement('div');
  section.className = 'skills-section';

  const title = document.createElement('div');
  title.className = 'skills-title';
  title.textContent = '已安装技能';
  section.appendChild(title);

  workspace.forEach((skill) => {
    section.appendChild(renderSkillItem(skill, false));
  });

  skillsEl.appendChild(section);
}

async function loadSkillsModal() {
  if (!skillsModalList || !window.deskbot.getSkills) return;
  const data = await window.deskbot.getSkills();
  const builtin = data.builtin || [];

  skillsModalList.innerHTML = '';

  if (!builtin.length) {
    const emptyNote = document.createElement('p');
    emptyNote.className = 'note';
    emptyNote.textContent = '暂无内置技能';
    skillsModalList.appendChild(emptyNote);
    return;
  }

  builtin.forEach((skill) => {
    skillsModalList.appendChild(renderSkillItem(skill, true));
  });
}

function renderSkillItem(skill, isBuiltin) {
  const item = document.createElement('div');
  item.className = 'skill-item';

  const row = document.createElement('div');
  row.className = 'skill-row';

  const name = document.createElement('div');
  name.className = 'skill-name';
  name.textContent = skill.name;

  const actions = document.createElement('div');
  actions.className = 'skill-actions';

  const badge = document.createElement('span');
  const installed = Boolean(skill.installed || !isBuiltin);
  badge.className = `skill-badge ${installed ? 'installed' : ''}`;
  badge.textContent = installed ? '已安装' : '未安装';
  actions.appendChild(badge);

  if (isBuiltin && !installed) {
    const addBtn = document.createElement('button');
    addBtn.className = 'link';
    addBtn.type = 'button';
    addBtn.textContent = '添加';
    addBtn.addEventListener('click', async () => {
      const result = await window.deskbot.installSkill(skill.name, false);
      if (!result?.ok && result?.error === 'Skill already exists in workspace') {
        const overwrite = confirm('该技能已存在，是否覆盖？');
        if (overwrite) {
          await window.deskbot.installSkill(skill.name, true);
        }
      }
      loadSkills();
      loadSkillsModal();
    });
    actions.appendChild(addBtn);
  }

  row.appendChild(name);
  row.appendChild(actions);

  const desc = document.createElement('div');
  desc.className = 'skill-desc';
  desc.textContent = skill.description || '';

  item.appendChild(row);
  item.appendChild(desc);
  return item;
}

async function sendMessage(text) {
  const content = (text || input.value || '').trim();
  if (!content) return;

  input.value = '';
  autoResize();

  renderMessage({ role: 'user', text: content, actions: [] });
  setEmptyState();
  scrollToBottom();

  setStatus('正在理解你的需求…');

  const result = await window.deskbot.sendMessage(content);
  if (result?.reset) {
    chat.querySelectorAll('.message').forEach((node) => node.remove());
    clearStatus();
    setEmptyState();
    return;
  }

  if (result?.error) {
    clearStatus();
    renderError(result.message || '请求失败，请检查配置。');
    return;
  }

  clearStatus();
  if (result?.assistant) renderMessage(result.assistant);
  await loadReminders();
  await loadSkills();
}

function autoResize() {
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;
}

composer.addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage();
});

input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendMessage();
  }
});

resetBtn.addEventListener('click', async () => {
  await window.deskbot.reset();
  chat.querySelectorAll('.message').forEach((node) => node.remove());
  setEmptyState();
});

input.addEventListener('input', autoResize);

loadHistory();
loadReminders();
loadSkills();

if (refreshRemindersBtn) {
  refreshRemindersBtn.addEventListener('click', loadReminders);
}

if (refreshSkillsBtn) {
  refreshSkillsBtn.addEventListener('click', loadSkills);
}

if (openSkillsModalBtn) {
  openSkillsModalBtn.addEventListener('click', async () => {
    await loadSkillsModal();
    if (skillsModal) {
      skillsModal.classList.add('open');
      skillsModal.setAttribute('aria-hidden', 'false');
    }
  });
}

function closeSkillsModal() {
  if (!skillsModal) return;
  skillsModal.classList.remove('open');
  skillsModal.setAttribute('aria-hidden', 'true');
}

if (importSkillBtn) {
  importSkillBtn.addEventListener('click', async () => {
    const result = await window.deskbot.importSkill();
    if (result?.ok) {
      loadSkills();
      loadSkillsModal();
    } else if (result?.error && result.error !== 'canceled') {
      alert(result.error);
    }
  });
}

if (openSkillsBtn) {
  openSkillsBtn.addEventListener('click', async () => {
    await window.deskbot.openWorkspaceSkills();
  });
}

if (openRemindersBtn) {
  openRemindersBtn.addEventListener('click', openReminderModal);
}

if (closeRemindersBtn) {
  closeRemindersBtn.addEventListener('click', closeReminderModal);
}

if (closeSkillsBtn) {
  closeSkillsBtn.addEventListener('click', closeSkillsModal);
}

if (reminderModal) {
  reminderModal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset?.close) {
      closeReminderModal();
    }
  });
}

if (skillsModal) {
  skillsModal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset?.close) {
      closeSkillsModal();
    }
  });
}

async function loadSettings() {
  if (!window.deskbot.getLlmSettings) return;
  const data = await window.deskbot.getLlmSettings();
  if (settingsProvider) settingsProvider.value = data.provider || 'openai';
  if (settingsModel) settingsModel.value = data.model || '';
  if (settingsApiKey) settingsApiKey.value = data.apiKey || '';
  if (settingsWebSearchKey) settingsWebSearchKey.value = data.webSearchApiKey || '';
}

function closeSettingsModal() {
  if (!settingsModal) return;
  settingsModal.classList.remove('open');
  settingsModal.setAttribute('aria-hidden', 'true');
}

if (openSettingsBtn) {
  openSettingsBtn.addEventListener('click', async () => {
    await loadSettings();
    if (settingsModal) {
      settingsModal.classList.add('open');
      settingsModal.setAttribute('aria-hidden', 'false');
    }
  });
}

if (closeSettingsBtn) {
  closeSettingsBtn.addEventListener('click', closeSettingsModal);
}

if (settingsCancelBtn) {
  settingsCancelBtn.addEventListener('click', closeSettingsModal);
}

if (settingsForm) {
  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!window.deskbot.saveLlmSettings) return;
    const payload = {
      provider: settingsProvider?.value || 'openai',
      model: settingsModel?.value || '',
      apiKey: settingsApiKey?.value || '',
      webSearchApiKey: settingsWebSearchKey?.value || ''
    };
    const result = await window.deskbot.saveLlmSettings(payload);
    if (!result?.ok) {
      alert(result?.error || '保存失败');
      return;
    }
    closeSettingsModal();
  });
}

if (settingsModal) {
  settingsModal.addEventListener('click', (event) => {
    if (event.target && event.target.dataset?.close) {
      closeSettingsModal();
    }
  });
}

if (window.deskbot?.onEvent) {
  window.deskbot.onEvent((payload) => {
    if (!payload) return;
    if (payload.type === 'push' && payload.message) {
      clearStatus();
      renderMessage(payload.message);
    }
    if (payload.type === 'status' && payload.message) {
      if (payload.message.stage === 'done') {
        clearStatus();
      } else {
        setStatus(payload.message.text || '处理中…');
      }
    }
    if (payload.type === 'cron.updated') {
      loadReminders();
    }
  });
}

function setStatus(text) {
  if (!pendingStatusEl) {
    pendingStatusEl = renderMessage({ role: 'assistant', text, stage: 'status', actions: [] });
  } else {
    const bubble = pendingStatusEl.querySelector('.bubble');
    if (bubble) bubble.innerHTML = renderMarkdown(text);
  }
  scrollToBottom();
}

function clearStatus() {
  if (pendingStatusEl && pendingStatusEl.parentNode) {
    pendingStatusEl.parentNode.removeChild(pendingStatusEl);
  }
  pendingStatusEl = null;
}
