const { TelegramChannel } = require('./telegram');
const { WhatsAppChannel } = require('./whatsapp');

class ChannelManager {
  constructor(config, bus) {
    this.config = config;
    this.bus = bus;
    this.channels = new Map();
    this.dispatchTask = null;

    this.initChannels();
  }

  initChannels() {
    if (this.config.channels?.telegram?.enabled) {
      this.channels.set('telegram', new TelegramChannel(this.config.channels.telegram, this.bus, this.config.providers?.groq?.apiKey));
      console.log('Telegram channel enabled');
    }

    if (this.config.channels?.whatsapp?.enabled) {
      this.channels.set('whatsapp', new WhatsAppChannel(this.config.channels.whatsapp, this.bus));
      console.log('WhatsApp channel enabled');
    }
  }

  async startAll() {
    if (!this.channels.size) {
      console.warn('No channels enabled');
      return;
    }

    this.dispatchTask = this.dispatchOutbound();

    const tasks = [];
    for (const channel of this.channels.values()) {
      tasks.push(channel.start());
    }

    await Promise.all(tasks);
  }

  async stopAll() {
    if (this.dispatchTask && this.dispatchTask.cancel) {
      this.dispatchTask.cancel();
    }

    const tasks = [];
    for (const channel of this.channels.values()) {
      tasks.push(channel.stop());
    }
    await Promise.all(tasks);
  }

  async dispatchOutbound() {
    console.log('Outbound dispatcher started');

    while (true) {
      const msg = await this.bus.consumeOutbound();
      const channel = this.channels.get(msg.channel);
      if (!channel) {
        console.warn(`Unknown channel: ${msg.channel}`);
        continue;
      }

      try {
        await channel.send(msg);
      } catch (error) {
        console.error(`Error sending to ${msg.channel}:`, error);
      }
    }
  }

  getChannel(name) {
    return this.channels.get(name) || null;
  }

  getStatus() {
    const status = {};
    for (const [name, channel] of this.channels.entries()) {
      status[name] = {
        enabled: true,
        running: channel.isRunning
      };
    }
    return status;
  }

  get enabledChannels() {
    return Array.from(this.channels.keys());
  }
}

module.exports = {
  ChannelManager
};
