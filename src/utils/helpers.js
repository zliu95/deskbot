const fs = require('fs');
const path = require('path');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}

function getDataPath() {
  return ensureDir(path.join(process.env.HOME || process.env.USERPROFILE, '.nanobot'));
}

function getWorkspacePath(workspace) {
  const target = workspace
    ? path.resolve(workspace.replace(/^~(?=$|\/)/, process.env.HOME || ''))
    : path.join(getDataPath(), 'workspace');
  return ensureDir(target);
}

function getSessionsPath() {
  return ensureDir(path.join(getDataPath(), 'sessions'));
}

function getMemoryPath(workspace) {
  return ensureDir(path.join(workspace || getWorkspacePath(), 'memory'));
}

function getSkillsPath(workspace) {
  return ensureDir(path.join(workspace || getWorkspacePath(), 'skills'));
}

function todayDate() {
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

function timestamp() {
  return new Date().toISOString();
}

function truncateString(value, maxLen = 100, suffix = '...') {
  if (!value || value.length <= maxLen) return value;
  return value.slice(0, maxLen - suffix.length) + suffix;
}

function safeFilename(name) {
  const unsafe = /[<>:"/\\|?*]/g;
  return name.replace(unsafe, '_').trim();
}

function parseSessionKey(key) {
  const parts = key.split(':', 2);
  if (parts.length !== 2) {
    throw new Error(`Invalid session key: ${key}`);
  }
  return { channel: parts[0], chatId: parts[1] };
}

module.exports = {
  ensureDir,
  getDataPath,
  getWorkspacePath,
  getSessionsPath,
  getMemoryPath,
  getSkillsPath,
  todayDate,
  timestamp,
  truncateString,
  safeFilename,
  parseSessionKey
};
