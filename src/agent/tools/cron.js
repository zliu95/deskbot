const { Tool } = require('./base');
const { CronSchedule } = require('../../cron/types');

class CronAddTool extends Tool {
  constructor(service, onCreated = null) {
    super();
    this.service = service;
    this.onCreated = onCreated;
  }

  get name() {
    return 'cron_add';
  }

  get description() {
    return 'Schedule a reminder or recurring task. Use for time-based reminders.';
  }

  get parameters() {
    return {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Job name' },
        message: { type: 'string', description: 'Message to send to the agent when the job runs' },
        kind: { type: 'string', enum: ['at', 'every', 'cron'], description: 'Schedule type' },
        at: { type: 'string', description: 'Run once at ISO datetime (e.g. 2026-02-06T18:30:00)' },
        every_seconds: { type: 'integer', description: 'Run every N seconds' },
        cron: { type: 'string', description: 'Cron expression (e.g. 0 9 * * *)' },
        deliver: { type: 'boolean', description: 'Deliver response to a channel' },
        channel: { type: 'string', description: 'Channel name (e.g. desktop, telegram, whatsapp)' },
        to: { type: 'string', description: 'Recipient ID for delivery' }
      },
      required: ['message']
    };
  }

  async execute({ name, message, kind, at, every_seconds, cron, deliver = true, channel = null, to = null }) {
    if (!this.service) return 'Error: Cron service not available';

    let schedule = null;
    const now = Date.now();
    const fallbackText = `${name || ''} ${message || ''}`.trim();
    const safeName = name || `reminder_${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 12)}`;
    const safeMessage = message || name || '提醒事项';
    const inferredKind = kind || (cron ? 'cron' : (every_seconds ? 'every' : 'at'));

    if (inferredKind === 'at') {
      const ts = parseAt(at, fallbackText, now, every_seconds);
      const finalTs = ts || (now + 60 * 1000);
      if (!finalTs) return 'Error: Invalid or missing time for schedule';
      schedule = new CronSchedule({ kind: 'at', atMs: finalTs });
    } else if (inferredKind === 'every') {
      const seconds = Number(every_seconds || parseDelaySeconds(fallbackText));
      if (!seconds || seconds <= 0) return 'Error: Invalid every_seconds';
      schedule = new CronSchedule({ kind: 'every', everyMs: seconds * 1000 });
    } else if (inferredKind === 'cron') {
      if (!cron) return 'Error: Missing cron expression';
      schedule = new CronSchedule({ kind: 'cron', expr: cron });
    } else {
      return 'Error: Unknown schedule kind';
    }

    const targetChannel = channel || 'desktop';
    const shouldDeliver = targetChannel === 'desktop' ? true : Boolean(deliver);
    const job = this.service.addJob({
      name: safeName,
      schedule,
      message: safeMessage,
      deliver: shouldDeliver,
      channel: targetChannel,
      to,
      deleteAfterRun: false
    });

    if (this.onCreated) {
      try {
        this.onCreated(job);
      } catch (_error) {
        // ignore callback errors
      }
    }

    return `Scheduled job ${job.id} (${job.name})`;
  }
}

function parseAt(at, fallbackText, now, everySeconds) {
  if (at) {
    const numeric = Number(at);
    if (!Number.isNaN(numeric)) {
      if (numeric < 1e6) {
        return now + numeric * 1000;
      }
      if (numeric < 1e12) {
        return numeric * 1000;
      }
      return numeric;
    }

    const parsed = Date.parse(at);
    if (!Number.isNaN(parsed)) {
      if (parsed > now) return parsed;
      const drift = now - parsed;
      if (drift < 5 * 60 * 1000) {
        return now + 60 * 1000;
      }
      return null;
    }

    const delayFromText = parseDelaySeconds(at);
    if (delayFromText) {
      return now + delayFromText * 1000;
    }
  }

  if (everySeconds && Number(everySeconds) > 0) {
    return now + Number(everySeconds) * 1000;
  }

  const delay = parseDelaySeconds(fallbackText);
  if (delay) {
    return now + delay * 1000;
  }

  return null;
}

function parseDelaySeconds(text) {
  if (!text) return null;
  const zh = text.match(/(\d+)\s*(秒|分钟|分|小时|小时钟|小时後|小时后|分鐘|分鐘後|分鐘后)/);
  if (zh) {
    const value = Number(zh[1]);
    const unit = zh[2];
    if (unit.includes('秒')) return value;
    if (unit.includes('分') || unit.includes('分钟') || unit.includes('分鐘')) return value * 60;
    if (unit.includes('小时')) return value * 3600;
  }
  const en = text.match(/(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)/i);
  if (en) {
    const value = Number(en[1]);
    const unit = en[2].toLowerCase();
    if (unit.startsWith('s')) return value;
    if (unit.startsWith('m')) return value * 60;
    if (unit.startsWith('h')) return value * 3600;
  }
  return null;
}

module.exports = {
  CronAddTool
};
