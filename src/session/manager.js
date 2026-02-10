const fs = require('fs');
const path = require('path');
const { safeFilename, getSessionsPath } = require('../utils/helpers');

class Session {
  constructor({ key, messages = [], createdAt = new Date(), updatedAt = new Date(), metadata = {} }) {
    this.key = key;
    this.messages = messages;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
    this.metadata = metadata;
  }

  addMessage(role, content, extra = {}) {
    this.messages.push({
      role,
      content,
      timestamp: new Date().toISOString(),
      ...extra
    });
    this.updatedAt = new Date();
  }

  getHistory(maxMessages = 50) {
    const recent = this.messages.length > maxMessages
      ? this.messages.slice(-maxMessages)
      : this.messages;
    return recent.map((msg) => ({ role: msg.role, content: msg.content }));
  }

  clear() {
    this.messages = [];
    this.updatedAt = new Date();
  }
}

class SessionManager {
  constructor() {
    this.sessionsDir = getSessionsPath();
    this.cache = new Map();
  }

  getSessionPath(key) {
    const safeKey = safeFilename(key.replace(':', '_'));
    return path.join(this.sessionsDir, `${safeKey}.jsonl`);
  }

  getOrCreate(key) {
    if (this.cache.has(key)) {
      return this.cache.get(key);
    }
    const session = this.load(key) || new Session({ key });
    this.cache.set(key, session);
    return session;
  }

  load(key) {
    const filePath = this.getSessionPath(key);
    if (!fs.existsSync(filePath)) return null;

    try {
      const lines = fs.readFileSync(filePath, 'utf-8').split('\n').filter(Boolean);
      const messages = [];
      let metadata = {};
      let createdAt = null;

      for (const line of lines) {
        const data = JSON.parse(line);
        if (data._type === 'metadata') {
          metadata = data.metadata || {};
          createdAt = data.created_at ? new Date(data.created_at) : null;
        } else {
          messages.push(data);
        }
      }

      return new Session({
        key,
        messages,
        metadata,
        createdAt: createdAt || new Date(),
        updatedAt: new Date()
      });
    } catch (error) {
      console.warn(`Failed to load session ${key}:`, error);
      return null;
    }
  }

  save(session) {
    const filePath = this.getSessionPath(session.key);
    const lines = [];

    lines.push(JSON.stringify({
      _type: 'metadata',
      created_at: session.createdAt.toISOString(),
      updated_at: session.updatedAt.toISOString(),
      metadata: session.metadata
    }));

    for (const msg of session.messages) {
      lines.push(JSON.stringify(msg));
    }

    fs.writeFileSync(filePath, lines.join('\n') + '\n');
    this.cache.set(session.key, session);
  }

  delete(key) {
    this.cache.delete(key);
    const filePath = this.getSessionPath(key);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  }

  listSessions() {
    const entries = [];
    const files = fs.readdirSync(this.sessionsDir).filter((file) => file.endsWith('.jsonl'));

    for (const file of files) {
      try {
        const filePath = path.join(this.sessionsDir, file);
        const firstLine = fs.readFileSync(filePath, 'utf-8').split('\n')[0];
        if (!firstLine) continue;
        const data = JSON.parse(firstLine);
        if (data._type === 'metadata') {
          entries.push({
            key: file.replace('.jsonl', '').replace('_', ':'),
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            path: filePath
          });
        }
      } catch (_error) {
        continue;
      }
    }

    return entries.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
}

module.exports = {
  Session,
  SessionManager
};
