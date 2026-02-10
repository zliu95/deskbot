class InboundMessage {
  constructor({ channel, senderId, chatId, content, timestamp = new Date(), media = [], metadata = {} }) {
    this.channel = channel;
    this.senderId = senderId;
    this.chatId = chatId;
    this.content = content;
    this.timestamp = timestamp;
    this.media = media;
    this.metadata = metadata;
  }

  get sessionKey() {
    return `${this.channel}:${this.chatId}`;
  }
}

class OutboundMessage {
  constructor({ channel, chatId, content, replyTo = null, media = [], metadata = {} }) {
    this.channel = channel;
    this.chatId = chatId;
    this.content = content;
    this.replyTo = replyTo;
    this.media = media;
    this.metadata = metadata;
  }
}

module.exports = {
  InboundMessage,
  OutboundMessage
};
