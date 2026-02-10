const { LLMProvider, LLMResponse, ToolCallRequest } = require('./base');

class AnthropicProvider extends LLMProvider {
  constructor({ apiKey = null, apiBase = 'https://api.anthropic.com', defaultModel = 'claude-3-5-sonnet-20241022' } = {}) {
    super({ apiKey, apiBase });
    this.defaultModel = defaultModel;
  }

  async chat({ messages, tools = null, model = null, maxTokens = 4096, temperature = 0.7 } = {}) {
    const useModel = model || this.defaultModel;
    const { system, anthropicMessages } = convertMessages(messages);
    const payload = {
      model: useModel,
      max_tokens: maxTokens,
      temperature,
      system,
      messages: anthropicMessages
    };

    if (tools && tools.length) {
      payload.tools = tools.map((tool) => ({
        name: tool.function?.name,
        description: tool.function?.description,
        input_schema: tool.function?.parameters || { type: 'object' }
      }));
    }

    try {
      const response = await fetch(`${this.apiBase}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey || '',
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const text = await response.text();
        return new LLMResponse({
          content: `Error calling LLM: ${response.status} ${response.statusText} - ${text}`,
          finishReason: 'error'
        });
      }

      const data = await response.json();
      return this.parseResponse(data);
    } catch (error) {
      return new LLMResponse({
        content: `Error calling LLM: ${error}`,
        finishReason: 'error'
      });
    }
  }

  parseResponse(data) {
    const content = Array.isArray(data.content) ? data.content : [];
    const textParts = [];
    const toolCalls = [];

    content.forEach((item) => {
      if (item.type === 'text') {
        textParts.push(item.text);
      }
      if (item.type === 'tool_use') {
        toolCalls.push(new ToolCallRequest({
          id: item.id,
          name: item.name,
          arguments: item.input || {}
        }));
      }
    });

    return new LLMResponse({
      content: textParts.join(''),
      toolCalls,
      finishReason: data.stop_reason || 'stop',
      usage: data.usage || {}
    });
  }

  getDefaultModel() {
    return this.defaultModel;
  }
}

function convertMessages(messages) {
  const systemParts = [];
  const anthropicMessages = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      if (typeof msg.content === 'string') {
        systemParts.push(msg.content);
      }
      continue;
    }

    if (msg.role === 'tool') {
      anthropicMessages.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: msg.tool_call_id,
            content: String(msg.content || '')
          }
        ]
      });
      continue;
    }

    if (msg.role === 'assistant' && msg.tool_calls) {
      const content = [];
      if (msg.content) {
        content.push({ type: 'text', text: msg.content });
      }
      msg.tool_calls.forEach((call) => {
        const args = parseArgs(call.function?.arguments);
        content.push({
          type: 'tool_use',
          id: call.id,
          name: call.function?.name,
          input: args
        });
      });
      anthropicMessages.push({
        role: 'assistant',
        content
      });
      continue;
    }

    const text = extractText(msg.content);
    anthropicMessages.push({
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: [{ type: 'text', text }]
    });
  }

  return { system: systemParts.join('\n\n'), anthropicMessages };
}

function extractText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => (item.type === 'text' ? item.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function parseArgs(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch (_error) {
    return { raw };
  }
}

module.exports = {
  AnthropicProvider
};
