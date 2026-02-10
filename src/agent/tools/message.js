const { Tool } = require('./base');
const { OutboundMessage } = require('../../bus/events');

class MessageTool extends Tool {
  constructor({ sendCallback = null, defaultChannel = '', defaultChatId = '' } = {}) {
    super();
    this.sendCallback = sendCallback;
    this.defaultChannel = defaultChannel;
    this.defaultChatId = defaultChatId;
  }

  setContext(channel, chatId) {
    this.defaultChannel = channel;
    this.defaultChatId = chatId;
  }

  setSendCallback(callback) {
    this.sendCallback = callback;
  }

  get name() {
    return 'message';
  }

  get description() {
    return 'Send a message to the user. Use this when you want to communicate something.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'The message content to send' },
        channel: { type: 'string', description: 'Optional: target channel (telegram, discord, etc.)' },
        chat_id: { type: 'string', description: 'Optional: target chat/user ID' }
      },
      required: ['content']
    };
  }

  async execute({ content, channel, chat_id }) {
    const targetChannel = channel || this.defaultChannel;
    const targetChatId = chat_id || this.defaultChatId;

    if (!targetChannel || !targetChatId) return 'Error: No target channel/chat specified';
    if (!this.sendCallback) return 'Error: Message sending not configured';

    const msg = new OutboundMessage({
      channel: targetChannel,
      chatId: targetChatId,
      content
    });

    try {
      await this.sendCallback(msg);
      return `Message sent to ${targetChannel}:${targetChatId}`;
    } catch (error) {
      return `Error sending message: ${error}`;
    }
  }
}

module.exports = {
  MessageTool
};
