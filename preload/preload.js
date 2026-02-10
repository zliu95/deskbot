const { contextBridge, ipcRenderer } = require('electron');

// 仅暴露必要 API，保持渲染进程安全
contextBridge.exposeInMainWorld('deskbot', {
  getState: () => ipcRenderer.invoke('app.getState'),
  setSettings: (patch) => ipcRenderer.invoke('app.setSettings', patch),
  getHistory: () => ipcRenderer.invoke('chat.history'),
  sendMessage: (text) => ipcRenderer.invoke('chat.send', text),
  reset: () => ipcRenderer.invoke('chat.reset'),
  getReminders: () => ipcRenderer.invoke('cron.list'),
  getSkills: () => ipcRenderer.invoke('skills.list'),
  installSkill: (name, overwrite = false) => ipcRenderer.invoke('skills.install', { name, overwrite }),
  importSkill: () => ipcRenderer.invoke('skills.import'),
  openWorkspaceSkills: () => ipcRenderer.invoke('skills.openWorkspace'),
  getLlmSettings: () => ipcRenderer.invoke('settings.get'),
  saveLlmSettings: (payload) => ipcRenderer.invoke('settings.update', payload),
  onEvent: (handler) => {
    ipcRenderer.on('deskbot.event', (_event, payload) => handler(payload));
  }
});
