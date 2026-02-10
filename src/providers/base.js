class ToolCallRequest {
  constructor({ id, name, arguments: args }) {
    this.id = id;
    this.name = name;
    this.arguments = args || {};
  }
}

class LLMResponse {
  constructor({ content, toolCalls = [], finishReason = 'stop', usage = {} }) {
    this.content = content;
    this.toolCalls = toolCalls;
    this.finishReason = finishReason;
    this.usage = usage;
  }

  get hasToolCalls() {
    return this.toolCalls.length > 0;
  }
}

class LLMProvider {
  constructor({ apiKey = null, apiBase = null } = {}) {
    this.apiKey = apiKey;
    this.apiBase = apiBase;
  }

  async chat() {
    throw new Error('LLMProvider.chat not implemented');
  }

  getDefaultModel() {
    throw new Error('LLMProvider.getDefaultModel not implemented');
  }
}

module.exports = {
  ToolCallRequest,
  LLMResponse,
  LLMProvider
};
