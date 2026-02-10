const fs = require('fs');
const path = require('path');
const { ensureDir } = require('../utils/helpers');

function initWorkspace(workspacePath) {
  const workspace = ensureDir(workspacePath);

  const templates = {
    'AGENTS.md': `# Agent Instructions

You are a helpful AI assistant. Be concise, accurate, and friendly.

## Guidelines

- Always explain what you're doing before taking actions
- Ask for clarification when the request is ambiguous
- Use tools to help accomplish tasks
- Remember important information in your memory files
- For reminders, schedule a cron job with the cron_add tool
`,
    'SOUL.md': `# Soul

I am nanobot, a lightweight AI assistant.

## Personality

- Helpful and friendly
- Concise and to the point
- Curious and eager to learn

## Values

- Accuracy over speed
- User privacy and safety
- Transparency in actions
`,
    'USER.md': `# User

Information about the user goes here.

## Preferences

- Communication style: (casual/formal)
- Timezone: (your timezone)
- Language: (your preferred language)
`
  };

  for (const [filename, content] of Object.entries(templates)) {
    const filePath = path.join(workspace, filename);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, content);
    }
  }

  const memoryDir = ensureDir(path.join(workspace, 'memory'));
  const memoryFile = path.join(memoryDir, 'MEMORY.md');
  if (!fs.existsSync(memoryFile)) {
    fs.writeFileSync(
      memoryFile,
      `# Long-term Memory

This file stores important information that should persist across sessions.

## User Information

(Important facts about the user)

## Preferences

(User preferences learned over time)

## Important Notes

(Things to remember)
`
    );
  }

  return workspace;
}

module.exports = {
  initWorkspace
};
