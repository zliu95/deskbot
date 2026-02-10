class AsyncQueue {
  constructor() {
    this.items = [];
    this.waiters = [];
  }

  push(item) {
    if (this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      waiter(item);
    } else {
      this.items.push(item);
    }
  }

  shift() {
    if (this.items.length > 0) {
      return Promise.resolve(this.items.shift());
    }
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  size() {
    return this.items.length;
  }
}

class MessageBus {
  constructor() {
    this.inbound = new AsyncQueue();
    this.outbound = new AsyncQueue();
    this.outboundSubscribers = new Map();
    this.running = false;
  }

  async publishInbound(msg) {
    this.inbound.push(msg);
  }

  async consumeInbound() {
    return this.inbound.shift();
  }

  async publishOutbound(msg) {
    this.outbound.push(msg);
  }

  async consumeOutbound() {
    return this.outbound.shift();
  }

  subscribeOutbound(channel, callback) {
    if (!this.outboundSubscribers.has(channel)) {
      this.outboundSubscribers.set(channel, []);
    }
    this.outboundSubscribers.get(channel).push(callback);
  }

  async dispatchOutbound() {
    this.running = true;
    while (this.running) {
      const msg = await this.consumeOutbound();
      const subscribers = this.outboundSubscribers.get(msg.channel) || [];
      for (const callback of subscribers) {
        try {
          await callback(msg);
        } catch (error) {
          console.error(`Error dispatching to ${msg.channel}:`, error);
        }
      }
    }
  }

  stop() {
    this.running = false;
  }

  get inboundSize() {
    return this.inbound.size();
  }

  get outboundSize() {
    return this.outbound.size();
  }
}

module.exports = {
  MessageBus
};
