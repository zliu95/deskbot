const { InboundMessage } = require('../bus/events');

class BaseChannel {
  constructor(config, bus) {
    this.config = config;
    this.bus = bus;
    this.running = false;
  }

  async start() {
    throw new Error('BaseChannel.start not implemented');
  }

  async stop() {
    throw new Error('BaseChannel.stop not implemented');
  }

  async send() {
    throw new Error('BaseChannel.send not implemented');
  }

  isAllowed(senderId) {
    const allowList = this.config?.allowFrom || [];
    if (!allowList.length) return true;

    const senderStr = String(senderId);
    if (allowList.includes(senderStr)) return true;

    if (senderStr.includes('|')) {
      return senderStr.split('|').some((part) => part && allowList.includes(part));
    }

    return false;
  }

  async handleMessage({ senderId, chatId, content, media = [], metadata = {} }) {
    if (!this.isAllowed(senderId)) return;

    const msg = new InboundMessage({
      channel: this.name,
      senderId: String(senderId),
      chatId: String(chatId),
      content,
      media,
      metadata
    });

    await this.bus.publishInbound(msg);
  }

  get isRunning() {
    return this.running;
  }
}

module.exports = {
  BaseChannel
};
