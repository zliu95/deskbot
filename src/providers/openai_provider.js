const { LLMProvider, LLMResponse, ToolCallRequest } = require('./base');

class OpenAIProvider extends LLMProvider {
  constructor({ apiKey = null, apiBase = null, defaultModel = 'anthropic/claude-opus-4-5' } = {}) {
    super({ apiKey, apiBase });
    this.defaultModel = defaultModel;

    this.isOpenRouter = Boolean(apiKey && apiKey.startsWith('sk-or-')) ||
      (apiBase && apiBase.includes('openrouter'));
    this.isVllm = Boolean(apiBase && !this.isOpenRouter);
  }

  async chat({ messages, tools = null, model = null, maxTokens = 4096, temperature = 0.7 } = {}) {
    const useModel = this.normalizeModel(model || this.defaultModel);
    const baseUrl = this.apiBase || (this.isOpenRouter ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1');

    const payload = {
      model: useModel,
      messages,
      max_tokens: maxTokens,
      temperature
    };

    if (tools && tools.length) {
      payload.tools = tools;
      payload.tool_choice = 'auto';
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeout);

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
      const cause = error && error.cause ? error.cause : null;
      const details = cause ? ` | ${cause.code || ''} ${cause.message || cause}`.trim() : '';
      return new LLMResponse({
        content: `Error calling LLM: ${error}${details}`,
        finishReason: 'error'
      });
    }
  }

  normalizeModel(model) {
    let normalized = model;

    if (this.isOpenRouter && normalized.startsWith('openrouter/')) {
      normalized = normalized.replace(/^openrouter\//, '');
    }

    if (this.isVllm) {
      normalized = normalized.replace(/^openai\//, '');
    }

    return normalized;
  }

  parseResponse(data) {
    const choice = data.choices && data.choices[0];
    const message = choice?.message || {};

    const toolCalls = [];
    if (message.tool_calls) {
      for (const call of message.tool_calls) {
        let args = call.function?.arguments || {};
        if (typeof args === 'string') {
          try {
            args = JSON.parse(args);
          } catch (_error) {
            args = { raw: args };
          }
        }
        toolCalls.push(new ToolCallRequest({
          id: call.id,
          name: call.function?.name,
          arguments: args
        }));
      }
    }

    const usage = data.usage
      ? {
        prompt_tokens: data.usage.prompt_tokens,
        completion_tokens: data.usage.completion_tokens,
        total_tokens: data.usage.total_tokens
      }
      : {};

    return new LLMResponse({
      content: message.content || '',
      toolCalls,
      finishReason: choice?.finish_reason || 'stop',
      usage
    });
  }

  buildHeaders() {
    const headers = {
      'Content-Type': 'application/json'
    };

    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    if (this.isOpenRouter) {
      headers['HTTP-Referer'] = 'https://deskbot.local';
      headers['X-Title'] = 'Deskbot';
    }

    return headers;
  }

  getDefaultModel() {
    return this.defaultModel;
  }
}

module.exports = {
  OpenAIProvider
};
