class CronSchedule {
  constructor({ kind, atMs = null, everyMs = null, expr = null, tz = null }) {
    this.kind = kind;
    this.atMs = atMs;
    this.everyMs = everyMs;
    this.expr = expr;
    this.tz = tz;
  }
}

class CronPayload {
  constructor({ kind = 'agent_turn', message = '', deliver = false, channel = null, to = null } = {}) {
    this.kind = kind;
    this.message = message;
    this.deliver = deliver;
    this.channel = channel;
    this.to = to;
  }
}

class CronJobState {
  constructor({ nextRunAtMs = null, lastRunAtMs = null, lastStatus = null, lastError = null } = {}) {
    this.nextRunAtMs = nextRunAtMs;
    this.lastRunAtMs = lastRunAtMs;
    this.lastStatus = lastStatus;
    this.lastError = lastError;
  }
}

class CronJob {
  constructor({ id, name, enabled = true, schedule, payload, state, createdAtMs = 0, updatedAtMs = 0, deleteAfterRun = false }) {
    this.id = id;
    this.name = name;
    this.enabled = enabled;
    this.schedule = schedule;
    this.payload = payload;
    this.state = state;
    this.createdAtMs = createdAtMs;
    this.updatedAtMs = updatedAtMs;
    this.deleteAfterRun = deleteAfterRun;
  }
}

class CronStore {
  constructor({ version = 1, jobs = [] } = {}) {
    this.version = version;
    this.jobs = jobs;
  }
}

module.exports = {
  CronSchedule,
  CronPayload,
  CronJobState,
  CronJob,
  CronStore
};
