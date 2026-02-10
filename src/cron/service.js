const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cronParser = require('cron-parser');
const { CronSchedule, CronPayload, CronJobState, CronJob, CronStore } = require('./types');

function nowMs() {
  return Date.now();
}

function computeNextRun(schedule, now) {
  if (schedule.kind === 'at') {
    return schedule.atMs && schedule.atMs > now ? schedule.atMs : null;
  }

  if (schedule.kind === 'every') {
    if (!schedule.everyMs || schedule.everyMs <= 0) return null;
    return now + schedule.everyMs;
  }

  if (schedule.kind === 'cron' && schedule.expr) {
    try {
      const interval = cronParser.parseExpression(schedule.expr, { currentDate: new Date(now), tz: schedule.tz || undefined });
      return interval.next().getTime();
    } catch (_error) {
      return null;
    }
  }

  return null;
}

class CronService {
  constructor(storePath, onJob = null) {
    this.storePath = storePath;
    this.onJob = onJob;
    this.store = null;
    this.timer = null;
    this.running = false;
  }

  loadStore() {
    if (this.store) return this.store;

    if (fs.existsSync(this.storePath)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.storePath, 'utf-8'));
        const jobs = (data.jobs || []).map((j) => new CronJob({
          id: j.id,
          name: j.name,
          enabled: j.enabled !== false,
          schedule: new CronSchedule({
            kind: j.schedule.kind,
            atMs: j.schedule.atMs,
            everyMs: j.schedule.everyMs,
            expr: j.schedule.expr,
            tz: j.schedule.tz
          }),
          payload: new CronPayload({
            kind: j.payload?.kind || 'agent_turn',
            message: j.payload?.message || '',
            deliver: j.payload?.deliver || false,
            channel: j.payload?.channel || null,
            to: j.payload?.to || null
          }),
          state: new CronJobState({
            nextRunAtMs: j.state?.nextRunAtMs || null,
            lastRunAtMs: j.state?.lastRunAtMs || null,
            lastStatus: j.state?.lastStatus || null,
            lastError: j.state?.lastError || null
          }),
          createdAtMs: j.createdAtMs || 0,
          updatedAtMs: j.updatedAtMs || 0,
          deleteAfterRun: j.deleteAfterRun || false
        }));

        this.store = new CronStore({ version: data.version || 1, jobs });
      } catch (error) {
        console.warn('Failed to load cron store:', error);
        this.store = new CronStore();
      }
    } else {
      this.store = new CronStore();
    }

    return this.store;
  }

  saveStore() {
    if (!this.store) return;
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });

    const data = {
      version: this.store.version,
      jobs: this.store.jobs.map((job) => ({
        id: job.id,
        name: job.name,
        enabled: job.enabled,
        schedule: {
          kind: job.schedule.kind,
          atMs: job.schedule.atMs,
          everyMs: job.schedule.everyMs,
          expr: job.schedule.expr,
          tz: job.schedule.tz
        },
        payload: {
          kind: job.payload.kind,
          message: job.payload.message,
          deliver: job.payload.deliver,
          channel: job.payload.channel,
          to: job.payload.to
        },
        state: {
          nextRunAtMs: job.state.nextRunAtMs,
          lastRunAtMs: job.state.lastRunAtMs,
          lastStatus: job.state.lastStatus,
          lastError: job.state.lastError
        },
        createdAtMs: job.createdAtMs,
        updatedAtMs: job.updatedAtMs,
        deleteAfterRun: job.deleteAfterRun
      }))
    };

    fs.writeFileSync(this.storePath, JSON.stringify(data, null, 2));
  }

  async start() {
    this.running = true;
    this.loadStore();
    this.recomputeNextRuns();
    this.saveStore();
    this.armTimer();
    console.log(`Cron service started with ${this.store?.jobs.length || 0} jobs`);
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  recomputeNextRuns() {
    if (!this.store) return;
    const now = nowMs();
    for (const job of this.store.jobs) {
      if (job.enabled) {
        job.state.nextRunAtMs = computeNextRun(job.schedule, now);
      }
    }
  }

  getNextWakeMs() {
    if (!this.store) return null;
    const times = this.store.jobs
      .filter((job) => job.enabled && job.state.nextRunAtMs)
      .map((job) => job.state.nextRunAtMs);
    if (!times.length) return null;
    return Math.min(...times);
  }

  armTimer() {
    if (this.timer) clearTimeout(this.timer);
    const nextWake = this.getNextWakeMs();
    if (!nextWake || !this.running) return;

    const delayMs = Math.max(0, nextWake - nowMs());
    this.timer = setTimeout(() => {
      if (this.running) {
        this.onTimer().catch((error) => console.error('Cron timer error:', error));
      }
    }, delayMs);
  }

  async onTimer() {
    if (!this.store) return;

    const now = nowMs();
    const dueJobs = this.store.jobs.filter((job) => job.enabled && job.state.nextRunAtMs && now >= job.state.nextRunAtMs);

    for (const job of dueJobs) {
      await this.executeJob(job);
    }

    this.saveStore();
    this.armTimer();
  }

  async executeJob(job) {
    const start = nowMs();
    console.log(`Cron: executing job '${job.name}' (${job.id})`);

    try {
      if (this.onJob) {
        await this.onJob(job);
      }
      job.state.lastStatus = 'ok';
      job.state.lastError = null;
    } catch (error) {
      job.state.lastStatus = 'error';
      job.state.lastError = String(error);
      console.error(`Cron: job '${job.name}' failed:`, error);
    }

    job.state.lastRunAtMs = start;
    job.updatedAtMs = nowMs();

    if (job.schedule.kind === 'at') {
      if (job.deleteAfterRun) {
        this.store.jobs = this.store.jobs.filter((item) => item.id !== job.id);
      } else {
        job.enabled = false;
        job.state.nextRunAtMs = null;
      }
    } else {
      job.state.nextRunAtMs = computeNextRun(job.schedule, nowMs());
    }
  }

  listJobs({ includeDisabled = false } = {}) {
    const store = this.loadStore();
    const jobs = includeDisabled ? store.jobs : store.jobs.filter((job) => job.enabled);
    return jobs.sort((a, b) => (a.state.nextRunAtMs || Infinity) - (b.state.nextRunAtMs || Infinity));
  }

  addJob({ name, schedule, message, deliver = false, channel = null, to = null, deleteAfterRun = false }) {
    const store = this.loadStore();
    const now = nowMs();

    const job = new CronJob({
      id: crypto.randomUUID().slice(0, 8),
      name,
      enabled: true,
      schedule,
      payload: new CronPayload({ message, deliver, channel, to }),
      state: new CronJobState({ nextRunAtMs: computeNextRun(schedule, now) }),
      createdAtMs: now,
      updatedAtMs: now,
      deleteAfterRun
    });

    store.jobs.push(job);
    this.saveStore();
    this.armTimer();

    console.log(`Cron: added job '${name}' (${job.id})`);
    return job;
  }

  removeJob(jobId) {
    const store = this.loadStore();
    const before = store.jobs.length;
    store.jobs = store.jobs.filter((job) => job.id !== jobId);
    const removed = store.jobs.length < before;

    if (removed) {
      this.saveStore();
      this.armTimer();
      console.log(`Cron: removed job ${jobId}`);
    }

    return removed;
  }

  enableJob(jobId, enabled = true) {
    const store = this.loadStore();
    for (const job of store.jobs) {
      if (job.id === jobId) {
        job.enabled = enabled;
        job.updatedAtMs = nowMs();
        if (enabled) {
          job.state.nextRunAtMs = computeNextRun(job.schedule, nowMs());
        } else {
          job.state.nextRunAtMs = null;
        }
        this.saveStore();
        this.armTimer();
        return job;
      }
    }
    return null;
  }

  async runJob(jobId, { force = false } = {}) {
    const store = this.loadStore();
    for (const job of store.jobs) {
      if (job.id === jobId) {
        if (!force && !job.enabled) return false;
        await this.executeJob(job);
        this.saveStore();
        this.armTimer();
        return true;
      }
    }
    return false;
  }

  status() {
    const store = this.loadStore();
    return {
      enabled: this.running,
      jobs: store.jobs.length,
      nextWakeAtMs: this.getNextWakeMs()
    };
  }
}

module.exports = {
  CronService,
  computeNextRun
};
