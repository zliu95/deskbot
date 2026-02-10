const crypto = require('crypto');
const { ToolRegistry } = require('./tools/registry');
const { ReadFileTool, WriteFileTool, ListDirTool } = require('./tools/filesystem');
const { ExecTool } = require('./tools/shell');
const { WebSearchTool, WebFetchTool } = require('./tools/web');
const { InboundMessage } = require('../bus/events');

class SubagentManager {
  constructor({ provider, workspace, bus, model = null, braveApiKey = null, onStatus = null }) {
    this.provider = provider;
    this.workspace = workspace;
    this.bus = bus;
    this.model = model || provider.getDefaultModel();
    this.braveApiKey = braveApiKey;
    this.onStatus = onStatus;
    this.runningTasks = new Map();
  }

  async spawn({ task, label = null, originChannel = 'cli', originChatId = 'direct' }) {
    const taskId = crypto.randomUUID().slice(0, 8);
    const displayLabel = label || (task.length > 30 ? `${task.slice(0, 30)}...` : task);

    const origin = { channel: originChannel, chatId: originChatId };

    const runPromise = this.runSubagent(taskId, task, displayLabel, origin);
    this.runningTasks.set(taskId, runPromise);

    runPromise.finally(() => this.runningTasks.delete(taskId));

    console.log(`Spawned subagent [${taskId}]: ${displayLabel}`);
    if (this.onStatus) {
      this.onStatus({
        stage: 'subagent',
        text: `子任务已启动：${displayLabel}`,
        sessionKey: `${originChannel}:${originChatId}`
      });
    }
    return `Subagent [${displayLabel}] started (id: ${taskId}). I'll notify you when it completes.`;
  }

  async runSubagent(taskId, task, label, origin) {
    console.log(`Subagent [${taskId}] starting task: ${label}`);

    try {
      const tools = new ToolRegistry();
      tools.register(new ReadFileTool());
      tools.register(new WriteFileTool());
      tools.register(new ListDirTool());
      tools.register(new ExecTool({ workingDir: this.workspace }));
      tools.register(new WebSearchTool({ apiKey: this.braveApiKey }));
      tools.register(new WebFetchTool());

      const systemPrompt = this.buildSubagentPrompt(task);
      let messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: task }
      ];

      let iteration = 0;
      let finalResult = null;

      while (iteration < 15) {
        iteration += 1;
        const response = await this.provider.chat({
          messages,
          tools: tools.getDefinitions(),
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

          messages.push({
            role: 'assistant',
            content: response.content || '',
            tool_calls: toolCallDicts
          });

          for (const call of response.toolCalls) {
            const result = await tools.execute(call.name, call.arguments);
            messages.push({
              role: 'tool',
              tool_call_id: call.id,
              name: call.name,
              content: result
            });
          }
        } else {
          finalResult = response.content;
          break;
        }
      }

      if (!finalResult) {
        finalResult = 'Task completed but no final response was generated.';
      }

      console.log(`Subagent [${taskId}] completed successfully`);
      if (this.onStatus) {
        this.onStatus({
          stage: 'subagent_done',
          text: `子任务完成：${label}`,
          sessionKey: `${origin.channel}:${origin.chatId}`
        });
      }
      await this.announceResult(taskId, label, task, finalResult, origin, 'ok');
    } catch (error) {
      console.error(`Subagent [${taskId}] failed:`, error);
      if (this.onStatus) {
        this.onStatus({
          stage: 'subagent_error',
          text: `子任务失败：${label}`,
          sessionKey: `${origin.channel}:${origin.chatId}`
        });
      }
      await this.announceResult(taskId, label, task, `Error: ${error}`, origin, 'error');
    }
  }

  async announceResult(taskId, label, task, result, origin, status) {
    const statusText = status === 'ok' ? 'completed successfully' : 'failed';

    const content = `[Subagent '${label}' ${statusText}]\n\nTask: ${task}\n\nResult:\n${result}\n\nSummarize this naturally for the user. Keep it brief (1-2 sentences). Do not mention technical details like "subagent" or task IDs.`;

    const msg = new InboundMessage({
      channel: 'system',
      senderId: 'subagent',
      chatId: `${origin.channel}:${origin.chatId}`,
      content
    });

    await this.bus.publishInbound(msg);
    console.log(`Subagent [${taskId}] announced result to ${origin.channel}:${origin.chatId}`);
  }

  buildSubagentPrompt(task) {
    return `# Subagent\n\nYou are a subagent spawned by the main agent to complete a specific task.\n\n## Your Task\n${task}\n\n## Rules\n1. Stay focused - complete only the assigned task, nothing else\n2. Your final response will be reported back to the main agent\n3. Do not initiate conversations or take on side tasks\n4. Be concise but informative in your findings\n\n## What You Can Do\n- Read and write files in the workspace\n- Execute shell commands\n- Search the web and fetch web pages\n- Complete the task thoroughly\n\n## What You Cannot Do\n- Send messages directly to users (no message tool available)\n- Spawn other subagents\n- Access the main agent's conversation history\n\n## Workspace\nYour workspace is at: ${this.workspace}\n\nWhen you have completed the task, provide a clear summary of your findings or actions.`;
  }

  getRunningCount() {
    return this.runningTasks.size;
  }
}

module.exports = {
  SubagentManager
};
