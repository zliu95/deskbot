const { Tool } = require('./base');

class SpawnTool extends Tool {
  constructor(manager) {
    super();
    this.manager = manager;
    this.originChannel = 'cli';
    this.originChatId = 'direct';
  }

  setContext(channel, chatId) {
    this.originChannel = channel;
    this.originChatId = chatId;
  }

  get name() {
    return 'spawn';
  }

  get description() {
    return 'Spawn a subagent to handle a task in the background. Use this for complex tasks.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        task: { type: 'string', description: 'The task for the subagent to complete' },
        label: { type: 'string', description: 'Optional short label for the task (for display)' }
      },
      required: ['task']
    };
  }

  async execute({ task, label }) {
    return this.manager.spawn({
      task,
      label,
      originChannel: this.originChannel,
      originChatId: this.originChatId
    });
  }
}

module.exports = {
  SpawnTool
};
