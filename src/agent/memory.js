const fs = require('fs');
const path = require('path');
const { ensureDir, todayDate } = require('../utils/helpers');

class MemoryStore {
  constructor(workspace) {
    this.workspace = workspace;
    this.memoryDir = ensureDir(path.join(workspace, 'memory'));
    this.memoryFile = path.join(this.memoryDir, 'MEMORY.md');
  }

  getTodayFile() {
    return path.join(this.memoryDir, `${todayDate()}.md`);
  }

  readToday() {
    const filePath = this.getTodayFile();
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
  }

  appendToday(content) {
    const filePath = this.getTodayFile();
    if (fs.existsSync(filePath)) {
      const existing = fs.readFileSync(filePath, 'utf-8');
      fs.writeFileSync(filePath, `${existing}\n${content}`);
      return;
    }
    const header = `# ${todayDate()}\n\n`;
    fs.writeFileSync(filePath, header + content);
  }

  readLongTerm() {
    return fs.existsSync(this.memoryFile) ? fs.readFileSync(this.memoryFile, 'utf-8') : '';
  }

  writeLongTerm(content) {
    fs.writeFileSync(this.memoryFile, content);
  }

  getRecentMemories(days = 7) {
    const results = [];
    const today = new Date();

    for (let i = 0; i < days; i += 1) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      const dateStr = date.toISOString().slice(0, 10);
      const filePath = path.join(this.memoryDir, `${dateStr}.md`);
      if (fs.existsSync(filePath)) {
        results.push(fs.readFileSync(filePath, 'utf-8'));
      }
    }

    return results.join('\n\n---\n\n');
  }

  listMemoryFiles() {
    if (!fs.existsSync(this.memoryDir)) return [];
    return fs
      .readdirSync(this.memoryDir)
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.md$/.test(name))
      .sort()
      .reverse()
      .map((name) => path.join(this.memoryDir, name));
  }

  getMemoryContext() {
    const parts = [];
    const longTerm = this.readLongTerm();
    if (longTerm) {
      parts.push(`## Long-term Memory\n${longTerm}`);
    }
    const today = this.readToday();
    if (today) {
      parts.push(`## Today's Notes\n${today}`);
    }
    return parts.length ? parts.join('\n\n') : '';
  }
}

module.exports = {
  MemoryStore
};
