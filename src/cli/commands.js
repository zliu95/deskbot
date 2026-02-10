const fs = require('fs');
const path = require('path');
const { Command } = require('commander');
const readline = require('readline');
const { loadConfig, saveConfig, getConfigPath } = require('../config/loader');
const { createDefaultConfig } = require('../config/schema');
const { getWorkspacePath, getDataPath } = require('../utils/helpers');
const { initWorkspace } = require('../workspace/init');
const { MessageBus } = require('../bus/queue');
const { createProvider } = require('../providers/factory');
const { AgentLoop } = require('../agent/loop');
const { ChannelManager } = require('../channels/manager');
const { CronService } = require('../cron/service');
const { CronSchedule } = require('../cron/types');
const { HeartbeatService } = require('../heartbeat/service');

function createCli() {
  const program = new Command();

  program
    .name('deskbot')
    .description('Deskbot - Node rewrite of nanobot')
    .option('-v, --version', 'Show version');

  program
    .command('onboard')
    .description('Initialize nanobot configuration and workspace')
    .option('--force', 'Overwrite existing config', false)
    .action((options) => onboard(options.force));

  program
    .command('gateway')
    .description('Start the deskbot gateway (channels + agent)')
    .option('-p, --port <port>', 'Gateway port', '18790')
    .option('-v, --verbose', 'Verbose output', false)
    .action(async () => gateway());

  program
    .command('agent')
    .description('Interact with the agent directly')
    .option('-m, --message <message>', 'Message to send to the agent')
    .option('-s, --session <session>', 'Session ID', 'cli:default')
    .action(async (opts) => agentCommand(opts));

  const channels = program.command('channels').description('Manage channels');
  channels.command('status').description('Show channel status').action(() => channelsStatus());
  channels.command('login').description('Link device via WhatsApp bridge QR code').action(() => channelsLogin());

  const cron = program.command('cron').description('Manage scheduled tasks');
  cron
    .command('list')
    .option('-a, --all', 'Include disabled jobs', false)
    .action((opts) => cronList(opts));

  cron
    .command('add')
    .requiredOption('-n, --name <name>', 'Job name')
    .requiredOption('-m, --message <message>', 'Message for agent')
    .option('-e, --every <seconds>', 'Run every N seconds')
    .option('-c, --cron <expr>', 'Cron expression')
    .option('--at <iso>', 'Run once at time (ISO format)')
    .option('-d, --deliver', 'Deliver response to channel', false)
    .option('--to <recipient>', 'Recipient for delivery')
    .option('--channel <channel>', 'Channel for delivery')
    .action((opts) => cronAdd(opts));

  cron
    .command('remove')
    .argument('<id>', 'Job ID')
    .action((id) => cronRemove(id));

  cron
    .command('run')
    .argument('<id>', 'Job ID')
    .option('--force', 'Run even if disabled', false)
    .action((id, opts) => cronRun(id, opts));

  cron
    .command('enable')
    .argument('<id>', 'Job ID')
    .action((id) => cronEnable(id, true));

  cron
    .command('disable')
    .argument('<id>', 'Job ID')
    .action((id) => cronEnable(id, false));

  return program;
}

function onboard(force) {
  const configPath = getConfigPath();
  if (fs.existsSync(configPath) && !force) {
    console.log(`Config already exists at ${configPath}. Use --force to overwrite.`);
    return;
  }

  const config = createDefaultConfig();
  saveConfig(config, configPath);
  console.log(`✓ Created config at ${configPath}`);

  const workspace = getWorkspacePath(config.agents.defaults.workspace);
  initWorkspace(workspace);
  console.log(`✓ Created workspace at ${workspace}`);

  console.log('\nDeskbot is ready!');
  console.log('Next steps:');
  console.log('  1. Add your API key to ~/.nanobot/config.json');
  console.log('  2. Chat: deskbot agent -m "Hello!"');
}

async function gateway() {
  const config = loadConfig();
  const { provider } = createProvider(config);
  if (!provider) {
    console.error('Error: No API key configured.');
    process.exit(1);
  }

  const bus = new MessageBus();

  const agent = new AgentLoop({
    bus,
    provider,
    workspace: getWorkspacePath(config.agents.defaults.workspace),
    model: config.agents.defaults.model,
    maxIterations: config.agents.defaults.maxToolIterations,
    braveApiKey: config.tools.web.search.apiKey || null
  });

  const cronStorePath = path.join(getDataPath(), 'cron', 'jobs.json');
  const cron = new CronService(cronStorePath, async (job) => {
    const response = await agent.processDirect(job.payload.message, `cron:${job.id}`);
    if (job.payload.deliver && job.payload.to) {
      await bus.publishOutbound({
        channel: job.payload.channel || 'whatsapp',
        chatId: job.payload.to,
        content: response || ''
      });
    }
    return response;
  });

  const heartbeat = new HeartbeatService({
    workspace: getWorkspacePath(config.agents.defaults.workspace),
    onHeartbeat: async (prompt) => agent.processDirect(prompt, 'heartbeat'),
    intervalS: 30 * 60,
    enabled: true
  });

  const channels = new ChannelManager(config, bus);

  console.log(`✓ Channels enabled: ${channels.enabledChannels.join(', ') || 'none'}`);

  await cron.start();
  await heartbeat.start();

  process.on('SIGINT', async () => {
    console.log('\nShutting down...');
    heartbeat.stop();
    cron.stop();
    agent.stop();
    await channels.stopAll();
    process.exit(0);
  });

  await Promise.all([agent.run(), channels.startAll()]);
}

async function agentCommand({ message, session }) {
  const config = loadConfig();
  const { provider } = createProvider(config);
  if (!provider) {
    console.error('Error: No API key configured.');
    process.exit(1);
  }

  const bus = new MessageBus();

  const agent = new AgentLoop({
    bus,
    provider,
    workspace: getWorkspacePath(config.agents.defaults.workspace),
    braveApiKey: config.tools.web.search.apiKey || null
  });

  if (message) {
    const response = await agent.processDirect(message, session);
    console.log(`\n🐈 ${response}`);
    return;
  }

  console.log('🐈 Interactive mode (Ctrl+C to exit)\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const ask = () => {
    rl.question('You: ', async (input) => {
      if (!input.trim()) return ask();
      const response = await agent.processDirect(input, session);
      console.log(`\n🐈 ${response}\n`);
      ask();
    });
  };

  ask();
}

function channelsStatus() {
  const config = loadConfig();
  const wa = config.channels.whatsapp;
  const tg = config.channels.telegram;

  console.log('Channel Status');
  console.log(`- WhatsApp: ${wa.enabled ? 'enabled' : 'disabled'} (${wa.bridgeUrl})`);
  console.log(`- Telegram: ${tg.enabled ? 'enabled' : 'disabled'}`);
}

function channelsLogin() {
  const bridgeDir = findBridgeDir();
  if (!bridgeDir) {
    console.error('Bridge source not found. Please check nanobot/bridge.');
    return;
  }

  const { spawnSync } = require('child_process');
  console.log('Starting bridge...');
  console.log('Scan the QR code to connect.\n');

  spawnSync('npm', ['install'], { cwd: bridgeDir, stdio: 'inherit' });
  spawnSync('npm', ['start'], { cwd: bridgeDir, stdio: 'inherit' });
}

function findBridgeDir() {
  const repoBridge = path.resolve(__dirname, '..', '..', '..', 'nanobot', 'bridge');
  if (fs.existsSync(path.join(repoBridge, 'package.json'))) return repoBridge;
  return null;
}

function cronList(opts) {
  const storePath = path.join(getDataPath(), 'cron', 'jobs.json');
  const service = new CronService(storePath);
  const jobs = service.listJobs({ includeDisabled: opts.all });

  if (!jobs.length) {
    console.log('No scheduled jobs.');
    return;
  }

  console.log('Scheduled Jobs');
  for (const job of jobs) {
    let schedule = 'one-time';
    if (job.schedule.kind === 'every') schedule = `every ${Math.floor(job.schedule.everyMs / 1000)}s`;
    if (job.schedule.kind === 'cron') schedule = job.schedule.expr || '';
    const nextRun = job.state.nextRunAtMs ? new Date(job.state.nextRunAtMs).toLocaleString() : '';
    console.log(`- ${job.id} | ${job.name} | ${schedule} | ${job.enabled ? 'enabled' : 'disabled'} | ${nextRun}`);
  }
}

function cronAdd(opts) {
  const storePath = path.join(getDataPath(), 'cron', 'jobs.json');
  const service = new CronService(storePath);

  let schedule = null;
  if (opts.every) {
    schedule = new CronSchedule({ kind: 'every', everyMs: Number(opts.every) * 1000 });
  } else if (opts.cron) {
    schedule = new CronSchedule({ kind: 'cron', expr: opts.cron });
  } else if (opts.at) {
    schedule = new CronSchedule({ kind: 'at', atMs: Date.parse(opts.at) });
  } else {
    console.error('Must specify --every, --cron, or --at');
    return;
  }

  const job = service.addJob({
    name: opts.name,
    schedule,
    message: opts.message,
    deliver: opts.deliver,
    channel: opts.channel || null,
    to: opts.to || null,
    deleteAfterRun: schedule.kind === 'at'
  });

  console.log(`Added job ${job.id}`);
}

function cronRemove(id) {
  const storePath = path.join(getDataPath(), 'cron', 'jobs.json');
  const service = new CronService(storePath);
  const removed = service.removeJob(id);
  console.log(removed ? `Removed job ${id}` : `Job ${id} not found`);
}

async function cronRun(id, opts) {
  const storePath = path.join(getDataPath(), 'cron', 'jobs.json');
  const service = new CronService(storePath);
  const ok = await service.runJob(id, { force: opts.force });
  console.log(ok ? `Ran job ${id}` : `Job ${id} not found or disabled`);
}

function cronEnable(id, enabled) {
  const storePath = path.join(getDataPath(), 'cron', 'jobs.json');
  const service = new CronService(storePath);
  const job = service.enableJob(id, enabled);
  if (job) {
    console.log(`${enabled ? 'Enabled' : 'Disabled'} job ${id}`);
  } else {
    console.log(`Job ${id} not found`);
  }
}

module.exports = {
  createCli
};
