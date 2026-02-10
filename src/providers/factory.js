const { OpenAIProvider } = require('./openai_provider');
const { AnthropicProvider } = require('./anthropic_provider');

function createProvider(config) {
  const providers = config.providers || {};
  const candidates = [
    { name: 'openrouter', type: 'openai', apiKey: providers.openrouter?.apiKey, apiBase: providers.openrouter?.apiBase || 'https://openrouter.ai/api/v1' },
    { name: 'openai', type: 'openai', apiKey: providers.openai?.apiKey, apiBase: providers.openai?.apiBase || 'https://api.openai.com/v1' },
    { name: 'anthropic', type: 'anthropic', apiKey: providers.anthropic?.apiKey, apiBase: providers.anthropic?.apiBase || 'https://api.anthropic.com' },
    { name: 'doubao', type: 'openai', apiKey: providers.doubao?.apiKey, apiBase: providers.doubao?.apiBase || 'https://ark.cn-beijing.volces.com/api/v3' },
    { name: 'deepseek', type: 'openai', apiKey: providers.deepseek?.apiKey, apiBase: providers.deepseek?.apiBase || 'https://api.deepseek.com/v1' },
    { name: 'qwen', type: 'openai', apiKey: providers.qwen?.apiKey, apiBase: providers.qwen?.apiBase || 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
    { name: 'glm', type: 'openai', apiKey: providers.glm?.apiKey, apiBase: providers.glm?.apiBase || 'https://open.bigmodel.cn/api/paas/v4' },
    { name: 'zhipu', type: 'openai', apiKey: providers.zhipu?.apiKey, apiBase: providers.zhipu?.apiBase || 'https://open.bigmodel.cn/api/paas/v4' },
    { name: 'groq', type: 'openai', apiKey: providers.groq?.apiKey, apiBase: 'https://api.groq.com/openai/v1' },
    { name: 'vllm', type: 'openai', apiKey: providers.vllm?.apiKey, apiBase: providers.vllm?.apiBase }
  ];

  const selected = candidates.find((item) => item.apiKey);
  if (!selected) return { provider: null, info: null };

  if (selected.type === 'anthropic') {
    return {
      provider: new AnthropicProvider({
        apiKey: selected.apiKey,
        apiBase: selected.apiBase,
        defaultModel: config.agents.defaults.model
      }),
      info: selected
    };
  }

  return {
    provider: new OpenAIProvider({
      apiKey: selected.apiKey,
      apiBase: selected.apiBase,
      defaultModel: config.agents.defaults.model
    }),
    info: selected
  };
}

module.exports = {
  createProvider
};
