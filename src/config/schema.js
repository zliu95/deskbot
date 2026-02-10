function createDefaultConfig() {
  return {
    agents: {
      defaults: {
        workspace: '~/.nanobot/workspace',
        // model: 'anthropic/claude-opus-4-5',
        model: 'gpt-4o',
        maxTokens: 8192,
        temperature: 0.7,
        maxToolIterations: 20
      }
    },
    channels: {
      whatsapp: {
        enabled: false,
        bridgeUrl: 'ws://localhost:3001',
        allowFrom: []
      },
      telegram: {
        enabled: false,
        token: '',
        allowFrom: []
      }
    },
    providers: {
      anthropic: { apiKey: '', apiBase: 'https://api.anthropic.com' },
      openai: { apiKey: '', apiBase: 'https://api.openai.com/v1' },
      openrouter: { apiKey: '', apiBase: 'https://openrouter.ai/api/v1' },
      groq: { apiKey: '', apiBase: 'https://api.groq.com/openai/v1' },
      doubao: { apiKey: '', apiBase: 'https://ark.cn-beijing.volces.com/api/v3' },
      deepseek: { apiKey: '', apiBase: 'https://api.deepseek.com/v1' },
      qwen: { apiKey: '', apiBase: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
      glm: { apiKey: '', apiBase: 'https://open.bigmodel.cn/api/paas/v4' },
      zhipu: { apiKey: '', apiBase: 'https://open.bigmodel.cn/api/paas/v4' },
      vllm: { apiKey: '', apiBase: null },
      gemini: { apiKey: '', apiBase: null }
    },
    gateway: {
      host: '0.0.0.0',
      port: 18790
    },
    tools: {
      web: {
        search: {
          apiKey: '',
          maxResults: 5
        }
      }
    }
  };
}

function getApiKey(config) {
  return (
    config.providers?.openrouter?.apiKey ||
    config.providers?.anthropic?.apiKey ||
    config.providers?.openai?.apiKey ||
    config.providers?.anthropic?.apiKey ||
    config.providers?.doubao?.apiKey ||
    config.providers?.deepseek?.apiKey ||
    config.providers?.qwen?.apiKey ||
    config.providers?.glm?.apiKey ||
    config.providers?.gemini?.apiKey ||
    config.providers?.zhipu?.apiKey ||
    config.providers?.groq?.apiKey ||
    config.providers?.vllm?.apiKey ||
    null
  );
}

function getApiBase(config) {
  if (config.providers?.openrouter?.apiKey) {
    return config.providers?.openrouter?.apiBase || 'https://openrouter.ai/api/v1';
  }
  if (config.providers?.zhipu?.apiKey) {
    return config.providers?.zhipu?.apiBase || null;
  }
  if (config.providers?.glm?.apiKey) {
    return config.providers?.glm?.apiBase || 'https://open.bigmodel.cn/api/paas/v4';
  }
  if (config.providers?.doubao?.apiKey) {
    return config.providers?.doubao?.apiBase || 'https://ark.cn-beijing.volces.com/api/v3';
  }
  if (config.providers?.deepseek?.apiKey) {
    return config.providers?.deepseek?.apiBase || 'https://api.deepseek.com/v1';
  }
  if (config.providers?.qwen?.apiKey) {
    return config.providers?.qwen?.apiBase || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  }
  if (config.providers?.vllm?.apiBase) {
    return config.providers?.vllm?.apiBase;
  }
  if (config.providers?.groq?.apiKey) {
    return 'https://api.groq.com/openai/v1';
  }
  return null;
}

module.exports = {
  createDefaultConfig,
  getApiKey,
  getApiBase
};
