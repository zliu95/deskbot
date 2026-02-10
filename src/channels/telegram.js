const fs = require('fs');
const path = require('path');
const TelegramBot = require('node-telegram-bot-api');
const { BaseChannel } = require('./base');
const { GroqTranscriptionProvider } = require('../providers/transcription');
const { ensureDir, getDataPath } = require('../utils/helpers');

function markdownToTelegramHtml(text) {
  if (!text) return '';

  const codeBlocks = [];
  text = text.replace(/```[\w]*\n?([\s\S]*?)```/g, (_, code) => {
    codeBlocks.push(code);
    return `\u0000CB${codeBlocks.length - 1}\u0000`;
  });

  const inlineCodes = [];
  text = text.replace(/`([^`]+)`/g, (_, code) => {
    inlineCodes.push(code);
    return `\u0000IC${inlineCodes.length - 1}\u0000`;
  });

  text = text.replace(/^#{1,6}\s+(.+)$/gm, '$1');
  text = text.replace(/^>\s*(.*)$/gm, '$1');

  text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  text = text.replace(/\[([^\]]+)]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  text = text.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  text = text.replace(/__(.+?)__/g, '<b>$1</b>');
  text = text.replace(/(?<![a-zA-Z0-9])_([^_]+)_(?![a-zA-Z0-9])/g, '<i>$1</i>');
  text = text.replace(/~~(.+?)~~/g, '<s>$1</s>');
  text = text.replace(/^[-*]\s+/gm, '• ');

  inlineCodes.forEach((code, idx) => {
    const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    text = text.replace(`\u0000IC${idx}\u0000`, `<code>${escaped}</code>`);
  });

  codeBlocks.forEach((code, idx) => {
    const escaped = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    text = text.replace(`\u0000CB${idx}\u0000`, `<pre><code>${escaped}</code></pre>`);
  });

  return text;
}

class TelegramChannel extends BaseChannel {
  constructor(config, bus, groqApiKey = '') {
    super(config, bus);
    this.name = 'telegram';
    this.groqApiKey = groqApiKey;
    this.bot = null;
  }

  async start() {
    if (!this.config?.token) {
      console.error('Telegram bot token not configured');
      return;
    }

    this.running = true;
    this.bot = new TelegramBot(this.config.token, { polling: true });

    this.bot.onText(/\/start/, async (msg) => {
      await this.bot.sendMessage(msg.chat.id, `👋 Hi ${msg.from?.first_name || ''}! I'm nanobot.\n\nSend me a message and I'll respond!`);
    });

    this.bot.on('message', async (msg) => {
      if (!msg || !msg.from) return;
      if (msg.text && msg.text.startsWith('/')) return;

      const senderId = msg.from.username ? `${msg.from.id}|${msg.from.username}` : String(msg.from.id);
      const chatId = msg.chat?.id;

      const contentParts = [];
      const mediaPaths = [];

      if (msg.text) contentParts.push(msg.text);
      if (msg.caption) contentParts.push(msg.caption);

      let mediaFile = null;
      let mediaType = null;

      if (msg.photo && msg.photo.length) {
        mediaFile = msg.photo[msg.photo.length - 1];
        mediaType = 'image';
      } else if (msg.voice) {
        mediaFile = msg.voice;
        mediaType = 'voice';
      } else if (msg.audio) {
        mediaFile = msg.audio;
        mediaType = 'audio';
      } else if (msg.document) {
        mediaFile = msg.document;
        mediaType = 'file';
      }

      if (mediaFile) {
        try {
          const mediaDir = ensureDir(path.join(getDataPath(), 'media'));
          const ext = this.getExtension(mediaType, mediaFile.mime_type);
          const filePath = await this.bot.downloadFile(mediaFile.file_id, mediaDir);
          const finalPath = ext ? `${filePath}${ext}` : filePath;
          if (ext && filePath && !filePath.endsWith(ext)) {
            fs.renameSync(filePath, finalPath);
          }
          mediaPaths.push(finalPath);

          if (mediaType === 'voice' || mediaType === 'audio') {
            const transcriber = new GroqTranscriptionProvider({ apiKey: this.groqApiKey });
            const transcription = await transcriber.transcribe(finalPath);
            if (transcription) contentParts.push(`[Voice] ${transcription}`);
          }
        } catch (error) {
          console.error('Telegram media download failed:', error);
        }
      }

      const content = contentParts.filter(Boolean).join('\n').trim();
      await this.handleMessage({
        senderId,
        chatId,
        content: content || '[Media message]',
        media: mediaPaths
      });
    });

    console.log('Telegram bot started');
  }

  async stop() {
    this.running = false;
    if (this.bot) {
      await this.bot.stopPolling();
      this.bot = null;
    }
  }

  async send(msg) {
    if (!this.bot) {
      console.warn('Telegram bot not running');
      return;
    }

    try {
      const htmlContent = markdownToTelegramHtml(msg.content);
      await this.bot.sendMessage(Number(msg.chatId), htmlContent, { parse_mode: 'HTML' });
    } catch (error) {
      console.warn('HTML parse failed, falling back to plain text:', error);
      await this.bot.sendMessage(Number(msg.chatId), msg.content);
    }
  }

  getExtension(mediaType, mime) {
    if (mime) {
      const map = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
        'audio/ogg': '.ogg',
        'audio/mpeg': '.mp3',
        'audio/wav': '.wav',
        'application/pdf': '.pdf'
      };
      if (map[mime]) return map[mime];
    }

    if (mediaType === 'voice') return '.ogg';
    if (mediaType === 'audio') return '.mp3';
    return '';
  }
}

module.exports = {
  TelegramChannel
};
