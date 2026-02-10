const { ContextBuilder } = require('./context');
const { ToolRegistry } = require('./tools/registry');
const { ReadFileTool, WriteFileTool, EditFileTool, ListDirTool } = require('./tools/filesystem');
const { ExecTool } = require('./tools/shell');
const { WebSearchTool, WebFetchTool } = require('./tools/web');
const { MessageTool } = require('./tools/message');
const { SpawnTool } = require('./tools/spawn');
const { SubagentManager } = require('./subagent');
const { SessionManager } = require('../session/manager');
const { OutboundMessage } = require('../bus/events');

class AgentLoop {
  constructor({ bus, provider, workspace, model = null, maxIterations = 20, braveApiKey = null, extraTools = [], onStatus = null }) {
    this.bus = bus;
    this.provider = provider;
    this.workspace = workspace;
    this.model = model || provider.getDefaultModel();
    this.maxIterations = maxIterations;
    this.braveApiKey = braveApiKey;
    this.extraTools = extraTools;
    this.onStatus = onStatus;

    this.context = new ContextBuilder(workspace);
    this.sessions = new SessionManager();
    this.tools = new ToolRegistry();
    this.subagents = new SubagentManager({
      provider,
      workspace,
      bus,
      model: this.model,
      braveApiKey,
      onStatus: this.onStatus
    });

    this.running = false;
    this.registerDefaultTools();
  }

  registerDefaultTools() {
    this.tools.register(new ReadFileTool({ workspace: this.workspace }));
    this.tools.register(new WriteFileTool({ workspace: this.workspace }));
    this.tools.register(new EditFileTool({ workspace: this.workspace }));
    this.tools.register(new ListDirTool({ workspace: this.workspace }));
    this.tools.register(new ExecTool({ workingDir: this.workspace }));
    this.tools.register(new WebSearchTool({ apiKey: this.braveApiKey }));
    this.tools.register(new WebFetchTool());

    const messageTool = new MessageTool({ sendCallback: (msg) => this.bus.publishOutbound(msg) });
    this.tools.register(messageTool);

    const spawnTool = new SpawnTool(this.subagents);
    this.tools.register(spawnTool);

    for (const tool of this.extraTools || []) {
      this.tools.register(tool);
    }
  }

  emitStatus(stage, text, meta = {}) {
    if (!this.onStatus) return;
    this.onStatus({ stage, text, ...meta });
  }

  async run() {
    this.running = true;
    console.log('Agent loop started');

    while (this.running) {
      try {
        const msg = await this.bus.consumeInbound();
        if (!msg) continue;

        try {
          const response = await this.processMessage(msg);
          if (response) await this.bus.publishOutbound(response);
        } catch (error) {
          console.error('Error processing message:', error);
          await this.bus.publishOutbound(new OutboundMessage({
            channel: msg.channel,
            chatId: msg.chatId,
            content: `Sorry, I encountered an error: ${error}`
          }));
        }
      } catch (error) {
        console.error('Agent loop error:', error);
      }
    }
  }

  stop() {
    this.running = false;
    console.log('Agent loop stopping');
  }

  async processMessage(msg) {
    if (msg.channel === 'system') {
      return this.processSystemMessage(msg);
    }

    console.log(`Processing message from ${msg.channel}:${msg.senderId}`);
    this.emitStatus('thinking', '正在理解你的需求…', { sessionKey: msg.sessionKey });

    const session = this.sessions.getOrCreate(msg.sessionKey);

    const messageTool = this.tools.get('message');
    if (messageTool) messageTool.setContext(msg.channel, msg.chatId);

    const spawnTool = this.tools.get('spawn');
    if (spawnTool) spawnTool.setContext(msg.channel, msg.chatId);

    let messages = this.context.buildMessages({
      history: session.getHistory(),
      currentMessage: msg.content,
      media: msg.media && msg.media.length ? msg.media : null
    });

    let iteration = 0;
    let finalContent = null;

    while (iteration < this.maxIterations) {
      iteration += 1;

      const response = await this.provider.chat({
        messages,
        tools: this.tools.getDefinitions(),
        model: this.model
      });

      if (response.hasToolCalls) {
        this.emitStatus('tool', `正在调用工具：${response.toolCalls.map((call) => call.name).join(', ')}`, {
          sessionKey: msg.sessionKey
        });
        const toolCallDicts = response.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments)
          }
        }));

        messages = this.context.addAssistantMessage(messages, response.content, toolCallDicts);

        for (const call of response.toolCalls) {
          if (call.name === 'spawn') {
            this.emitStatus('subagent', '已创建子任务，正在执行…', { sessionKey: msg.sessionKey });
          }
          const result = await this.tools.execute(call.name, call.arguments);
          if (typeof result === 'string' && result.toLowerCase().startsWith('error')) {
            this.emitStatus('tool_error', `工具执行失败：${call.name}`, { sessionKey: msg.sessionKey });
          }
          messages = this.context.addToolResult(messages, call.id, call.name, result);
        }
      } else {
        finalContent = response.content;
        break;
      }
    }

    if (!finalContent) {
      finalContent = "I've completed processing but have no response to give.";
    }

    session.addMessage('user', msg.content);
    session.addMessage('assistant', finalContent);
    this.sessions.save(session);

    this.emitStatus('done', '已完成', { sessionKey: msg.sessionKey });

    return new OutboundMessage({
      channel: msg.channel,
      chatId: msg.chatId,
      content: finalContent
    });
  }

  async processSystemMessage(msg) {
    let originChannel = 'cli';
    let originChatId = msg.chatId;

    if (msg.chatId.includes(':')) {
      const parts = msg.chatId.split(':');
      originChannel = parts[0];
      originChatId = parts.slice(1).join(':');
    }

    const sessionKey = `${originChannel}:${originChatId}`;
    const session = this.sessions.getOrCreate(sessionKey);

    const messageTool = this.tools.get('message');
    if (messageTool) messageTool.setContext(originChannel, originChatId);

    const spawnTool = this.tools.get('spawn');
    if (spawnTool) spawnTool.setContext(originChannel, originChatId);

    let messages = this.context.buildMessages({
      history: session.getHistory(),
      currentMessage: msg.content
    });

    let iteration = 0;
    let finalContent = null;

    while (iteration < this.maxIterations) {
      iteration += 1;

      const response = await this.provider.chat({
        messages,
        tools: this.tools.getDefinitions(),
        model: this.model
      });

      if (response.hasToolCalls) {
        const toolCallDicts = response.toolCalls.map((call) => ({
          id: call.id,
          type: 'function',
          function: {
            name: call.name,
            arguments: JSON.stringify(call.arguments)
          }
        }));

        messages = this.context.addAssistantMessage(messages, response.content, toolCallDicts);

        for (const call of response.toolCalls) {
          const result = await this.tools.execute(call.name, call.arguments);
          messages = this.context.addToolResult(messages, call.id, call.name, result);
        }
      } else {
        finalContent = response.content;
        break;
      }
    }

    if (!finalContent) {
      finalContent = 'Background task completed.';
    }

    session.addMessage('user', `[System: ${msg.senderId}] ${msg.content}`);
    session.addMessage('assistant', finalContent);
    this.sessions.save(session);

    return new OutboundMessage({
      channel: originChannel,
      chatId: originChatId,
      content: finalContent
    });
  }

  async processDirect(content, sessionKey = 'cli:direct') {
    const { InboundMessage } = require('../bus/events');
    let channel = 'cli';
    let chatId = 'direct';

    if (sessionKey.includes(':')) {
      const parts = sessionKey.split(':');
      channel = parts[0] || 'cli';
      chatId = parts.slice(1).join(':') || 'direct';
    } else if (sessionKey) {
      chatId = sessionKey;
    }

    const msg = new InboundMessage({
      channel,
      senderId: 'user',
      chatId,
      content
    });

    const response = await this.processMessage(msg);
    return response ? response.content : '';
  }
}

module.exports = {
  AgentLoop
};
