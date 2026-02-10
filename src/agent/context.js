const fs = require('fs');
const path = require('path');
const { MemoryStore } = require('./memory');
const { SkillsLoader } = require('./skills');

class ContextBuilder {
  constructor(workspace) {
    this.workspace = workspace;
    this.memory = new MemoryStore(workspace);
    this.skills = new SkillsLoader(workspace);
  }

  buildSystemPrompt(skillNames = null) {
    const parts = [];
    parts.push(this.getIdentity());

    const bootstrap = this.loadBootstrapFiles();
    if (bootstrap) parts.push(bootstrap);

    const memory = this.memory.getMemoryContext();
    if (memory) parts.push(`# Memory\n\n${memory}`);

    const alwaysSkills = this.skills.getAlwaysSkills();
    if (alwaysSkills.length) {
      const content = this.skills.loadSkillsForContext(alwaysSkills);
      if (content) parts.push(`# Active Skills\n\n${content}`);
    }

    const skillsSummary = this.skills.buildSkillsSummary();
    if (skillsSummary) {
      parts.push(`# Skills\n\nThe following skills extend your capabilities. To use a skill, read its SKILL.md file using the read_file tool.\nSkills with available="false" need dependencies installed first - you can try installing them with apt/brew.\n\n${skillsSummary}`);
    }

    return parts.join('\n\n---\n\n');
  }

  getIdentity() {
    const now = new Date();
    const timeStr = now.toISOString().replace('T', ' ').slice(0, 16);
    const workspacePath = path.resolve(this.workspace);

    return `# nanobot 🐈\n\nYou are nanobot, a helpful AI assistant. You have access to tools that allow you to:\n- Read, write, and edit files\n- Execute shell commands\n- Search the web and fetch web pages\n- Send messages to users on chat channels\n- Spawn subagents for complex background tasks\n- Schedule reminders and recurring jobs with the cron_add tool\n\n## Current Time\n${timeStr}\n\n## Workspace\nYour workspace is at: ${workspacePath}\n- Memory files: ${workspacePath}/memory/MEMORY.md\n- Daily notes: ${workspacePath}/memory/YYYY-MM-DD.md\n- Custom skills: ${workspacePath}/skills/{skill-name}/SKILL.md\n\nIMPORTANT: When responding to direct questions or conversations, reply directly with your text response.\nOnly use the 'message' tool when you need to send a message to a specific chat channel (like WhatsApp).\nFor normal conversation, just respond with text - do not call the message tool.\n\nAlways be helpful, accurate, and concise. When using tools, explain what you're doing.\nWhen remembering something, write to ${workspacePath}/memory/MEMORY.md`;
  }

  loadBootstrapFiles() {
    const files = ['AGENTS.md', 'SOUL.md', 'USER.md', 'TOOLS.md', 'IDENTITY.md'];
    const parts = [];

    for (const filename of files) {
      const filePath = path.join(this.workspace, filename);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        parts.push(`## ${filename}\n\n${content}`);
      }
    }

    return parts.length ? parts.join('\n\n') : '';
  }

  buildMessages({ history, currentMessage, skillNames = null, media = null }) {
    const messages = [];
    const systemPrompt = this.buildSystemPrompt(skillNames);
    messages.push({ role: 'system', content: systemPrompt });

    messages.push(...history);

    const userContent = this.buildUserContent(currentMessage, media);
    messages.push({ role: 'user', content: userContent });

    return messages;
  }

  buildUserContent(text, media) {
    if (!media || media.length === 0) return text;

    const images = [];
    for (const item of media) {
      const absPath = path.resolve(item);
      if (!fs.existsSync(absPath)) continue;
      const mime = this.guessMime(absPath);
      if (!mime || !mime.startsWith('image/')) continue;
      const data = fs.readFileSync(absPath);
      const b64 = data.toString('base64');
      images.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } });
    }

    if (!images.length) return text;
    return [...images, { type: 'text', text }];
  }

  guessMime(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const map = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp'
    };
    return map[ext] || null;
  }

  addToolResult(messages, toolCallId, toolName, result) {
    messages.push({
      role: 'tool',
      tool_call_id: toolCallId,
      name: toolName,
      content: result
    });
    return messages;
  }

  addAssistantMessage(messages, content, toolCalls = null) {
    const msg = { role: 'assistant', content: content || '' };
    if (toolCalls) msg.tool_calls = toolCalls;
    messages.push(msg);
    return messages;
  }
}

module.exports = {
  ContextBuilder
};
