const fs = require('fs');
const path = require('path');

const DEFAULT_HEARTBEAT_INTERVAL_S = 30 * 60;
const HEARTBEAT_PROMPT = 'Read HEARTBEAT.md in your workspace (if it exists).\nFollow any instructions or tasks listed there.\nIf nothing needs attention, reply with just: HEARTBEAT_OK';
const HEARTBEAT_OK_TOKEN = 'HEARTBEAT_OK';

function isHeartbeatEmpty(content) {
  if (!content) return true;

  const skip = new Set(['- [ ]', '* [ ]', '- [x]', '* [x]']);
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('<!--') || skip.has(trimmed)) {
      continue;
    }
    return false;
  }
  return true;
}

class HeartbeatService {
  constructor({ workspace, onHeartbeat = null, intervalS = DEFAULT_HEARTBEAT_INTERVAL_S, enabled = true }) {
    this.workspace = workspace;
    this.onHeartbeat = onHeartbeat;
    this.intervalS = intervalS;
    this.enabled = enabled;
    this.running = false;
    this.task = null;
  }

  get heartbeatFile() {
    return path.join(this.workspace, 'HEARTBEAT.md');
  }

  readHeartbeatFile() {
    if (!fs.existsSync(this.heartbeatFile)) return null;
    try {
      return fs.readFileSync(this.heartbeatFile, 'utf-8');
    } catch (_error) {
      return null;
    }
  }

  async start() {
    if (!this.enabled) {
      console.log('Heartbeat disabled');
      return;
    }

    this.running = true;
    this.task = this.runLoop();
    console.log(`Heartbeat started (every ${this.intervalS}s)`);
  }

  stop() {
    this.running = false;
  }

  async runLoop() {
    while (this.running) {
      await new Promise((resolve) => setTimeout(resolve, this.intervalS * 1000));
      if (!this.running) return;
      try {
        await this.tick();
      } catch (error) {
        console.error('Heartbeat error:', error);
      }
    }
  }

  async tick() {
    const content = this.readHeartbeatFile();
    if (isHeartbeatEmpty(content)) {
      return;
    }

    console.log('Heartbeat: checking for tasks...');
    if (this.onHeartbeat) {
      const response = await this.onHeartbeat(HEARTBEAT_PROMPT);
      const normalized = response ? response.toUpperCase().replace(/_/g, '') : '';
      const okToken = HEARTBEAT_OK_TOKEN.replace(/_/g, '');
      if (normalized.includes(okToken)) {
        console.log('Heartbeat: OK (no action needed)');
      } else {
        console.log('Heartbeat: completed task');
      }
    }
  }

  async triggerNow() {
    if (this.onHeartbeat) {
      return this.onHeartbeat(HEARTBEAT_PROMPT);
    }
    return null;
  }
}

module.exports = {
  HeartbeatService,
  HEARTBEAT_PROMPT,
  HEARTBEAT_OK_TOKEN
};
