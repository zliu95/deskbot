const WebSocket = require('ws');
const { BaseChannel } = require('./base');

class WhatsAppChannel extends BaseChannel {
  constructor(config, bus) {
    super(config, bus);
    this.name = 'whatsapp';
    this.ws = null;
    this.connected = false;
  }

  async start() {
    const bridgeUrl = this.config?.bridgeUrl || 'ws://localhost:3001';
    console.log(`Connecting to WhatsApp bridge at ${bridgeUrl}...`);

    this.running = true;

    while (this.running) {
      await this.connect(bridgeUrl);
      if (this.running) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  }

  async connect(bridgeUrl) {
    return new Promise((resolve) => {
      const ws = new WebSocket(bridgeUrl);
      this.ws = ws;

      ws.on('open', () => {
        this.connected = true;
        console.log('Connected to WhatsApp bridge');
      });

      ws.on('message', async (data) => {
        try {
          await this.handleBridgeMessage(String(data));
        } catch (error) {
          console.error('Error handling bridge message:', error);
        }
      });

      ws.on('close', () => {
        this.connected = false;
        this.ws = null;
        console.warn('WhatsApp bridge connection closed');
        resolve();
      });

      ws.on('error', (error) => {
        this.connected = false;
        this.ws = null;
        console.warn(`WhatsApp bridge connection error: ${error}`);
        resolve();
      });
    });
  }

  async stop() {
    this.running = false;
    this.connected = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  async send(msg) {
    if (!this.ws || !this.connected) {
      console.warn('WhatsApp bridge not connected');
      return;
    }

    const payload = {
      type: 'send',
      to: msg.chatId,
      text: msg.content
    };

    this.ws.send(JSON.stringify(payload));
  }

  async handleBridgeMessage(raw) {
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (_error) {
      console.warn(`Invalid JSON from bridge: ${raw.slice(0, 100)}`);
      return;
    }

    if (data.type === 'message') {
      const sender = data.sender || '';
      const content = data.content || '';
      const chatId = sender.includes('@') ? sender.split('@')[0] : sender;

      let finalContent = content;
      if (content === '[Voice Message]') {
        finalContent = '[Voice Message: Transcription not available for WhatsApp yet]';
      }

      await this.handleMessage({
        senderId: chatId,
        chatId: sender,
        content: finalContent,
        metadata: {
          message_id: data.id,
          timestamp: data.timestamp,
          is_group: data.isGroup || false
        }
      });
    } else if (data.type === 'status') {
      const status = data.status;
      console.log(`WhatsApp status: ${status}`);
      if (status === 'connected') this.connected = true;
      if (status === 'disconnected') this.connected = false;
    } else if (data.type === 'qr') {
      console.log('Scan QR code in the bridge terminal to connect WhatsApp');
    } else if (data.type === 'error') {
      console.error(`WhatsApp bridge error: ${data.error}`);
    }
  }
}

module.exports = {
  WhatsAppChannel
};
