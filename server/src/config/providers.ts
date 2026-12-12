import type { OpenAICompletionsCompat } from '@earendil-works/pi-ai';
import type { ProviderId, ProviderPreset } from '../types/contract.js';

export interface ModelPricing {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface ModelProfile {
  id: string;
  name: string;
  vision: boolean;
  audio: boolean;
  reasoning: boolean;
  contextWindow: number;
  maxTokens: number;
  cost: ModelPricing;
}

export interface InternalProviderConfig extends ProviderPreset {
  envVars: readonly string[];
  compat: OpenAICompletionsCompat;
  models: Record<string, ModelProfile>;
}

const DEFAULT_MIN_MAX_TOKENS = 16384;

export const PROVIDER_CONFIGS: Record<ProviderId, InternalProviderConfig> = {
  dashscope: {
    id: 'dashscope',
    name: '阿里云百炼 (Qwen)',
    badge: '推荐 · 原生视觉+低成本缓存',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen4-max',
    recommendedModels: ['qwen4-max', 'qwen4-35b-a3b', 'qwen3.8-max', 'qwen3.6-plus'],
    defaultVisionModel: 'qwen4-max',
    defaultAudioModel: 'qwen3.5-omni-plus',
    defaultSubagentModel: 'qwen4-35b-a3b',
    docHint:
      '支持 qwen4-max 原生视觉与 95% 前缀缓存折扣，子智能体默认 qwen4-35b-a3b，音频质检自动路由至 qwen3.5-omni-plus / qwen3-omni-flash',
    envVars: ['DASHSCOPE_API_KEY', 'QWEN_API_KEY'],
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: true,
      thinkingFormat: 'qwen',
      supportsThinkingTokenBudget: true,
      thinkingTokenBudgetField: 'thinking_budget',
      supportsReasoningEffort: false,
      supportsStrictMode: true,
      maxTokensField: 'max_tokens',
    },
    models: {
      'qwen4-max': {
        id: 'qwen4-max',
        name: 'Qwen4-Max',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 1_000_000,
        maxTokens: 32768,
        cost: { input: 1.5, output: 4.5, cacheRead: 0.075, cacheWrite: 1.5 },
      },
      'qwen4-35b-a3b': {
        id: 'qwen4-35b-a3b',
        name: 'Qwen4-35B-A3B',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 1_000_000,
        maxTokens: 16384,
        cost: { input: 0.06, output: 0.36, cacheRead: 0.003, cacheWrite: 0.06 },
      },
      'qwen3.8-max': {
        id: 'qwen3.8-max',
        name: 'Qwen3.8-Max',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 1_000_000,
        maxTokens: 32768,
        cost: { input: 1.2, output: 3.6, cacheRead: 0.06, cacheWrite: 1.2 },
      },
      'qwen3.6-plus': {
        id: 'qwen3.6-plus',
        name: 'Qwen3.6-Plus',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 1_000_000,
        maxTokens: 16384,
        cost: { input: 0.25, output: 0.9, cacheRead: 0.025, cacheWrite: 0.25 },
      },
      'qwen3.5-plus': {
        id: 'qwen3.5-plus',
        name: 'Qwen3.5-Plus',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 1_000_000,
        maxTokens: 16384,
        cost: { input: 0.2, output: 0.8, cacheRead: 0.02, cacheWrite: 0.2 },
      },
      'qwen-max': {
        id: 'qwen-max',
        name: 'Qwen-Max',
        vision: false,
        audio: false,
        reasoning: false,
        contextWindow: 128_000,
        maxTokens: 16384,
        cost: { input: 1.6, output: 6.4, cacheRead: 0.16, cacheWrite: 1.6 },
      },
      'qwen3-vl-plus': {
        id: 'qwen3-vl-plus',
        name: 'Qwen3-VL-Plus',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 128_000,
        maxTokens: 16384,
        cost: { input: 0.3, output: 1.2, cacheRead: 0.03, cacheWrite: 0.3 },
      },
      'qwen3.5-omni-plus': {
        id: 'qwen3.5-omni-plus',
        name: 'Qwen3.5-Omni-Plus',
        vision: true,
        audio: true,
        reasoning: false,
        contextWindow: 128_000,
        maxTokens: 16384,
        cost: { input: 0.25, output: 0.75, cacheRead: 0.05, cacheWrite: 0.25 },
      },
      'qwen3-omni-flash': {
        id: 'qwen3-omni-flash',
        name: 'Qwen3-Omni-Flash',
        vision: true,
        audio: true,
        reasoning: false,
        contextWindow: 128_000,
        maxTokens: 16384,
        cost: { input: 0.15, output: 0.47, cacheRead: 0.03, cacheWrite: 0.15 },
      },
      'qwen3.8-omni-flash': {
        id: 'qwen3.8-omni-flash',
        name: 'Qwen3.8-Omni-Flash',
        vision: true,
        audio: true,
        reasoning: false,
        contextWindow: 1_000_000,
        maxTokens: 16384,
        cost: { input: 0.15, output: 0.47, cacheRead: 0.03, cacheWrite: 0.15 },
      },
    },
  },

  moonshot: {
    id: 'moonshot',
    name: 'Moonshot (Kimi)',
    badge: '长上下文',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k3.1-pro',
    recommendedModels: ['kimi-k3.1-pro', 'kimi-k3', 'kimi-k2.7-code'],
    defaultVisionModel: 'kimi-k3.1-pro',
    defaultAudioModel: '',
    defaultSubagentModel: 'kimi-k3',
    docHint: '月之暗面开放平台 OpenAI 兼容接口，适合长剧本与史料检索',
    envVars: ['MOONSHOT_API_KEY', 'KIMI_API_KEY'],
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: true,
      thinkingFormat: 'openai',
      supportsReasoningEffort: true,
      requiresReasoningContentOnAssistantMessages: true,
      supportsStrictMode: false,
      maxTokensField: 'max_tokens',
    },
    models: {
      'kimi-k3.1-pro': {
        id: 'kimi-k3.1-pro',
        name: 'Kimi K3.1 Pro',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 256_000,
        maxTokens: 32768,
        cost: { input: 0.6, output: 2.5, cacheRead: 0.15, cacheWrite: 0.6 },
      },
      'kimi-k3': {
        id: 'kimi-k3',
        name: 'Kimi K3',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 256_000,
        maxTokens: 16384,
        cost: { input: 0.3, output: 1.2, cacheRead: 0.08, cacheWrite: 0.3 },
      },
      'kimi-k2.7-code': {
        id: 'kimi-k2.7-code',
        name: 'Kimi K2.7 Code',
        vision: false,
        audio: false,
        reasoning: true,
        contextWindow: 256_000,
        maxTokens: 16384,
        cost: { input: 0.3, output: 1.2, cacheRead: 0.08, cacheWrite: 0.3 },
      },
    },
  },

  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    badge: '极速推理',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-v4-pro',
    recommendedModels: ['deepseek-v4-pro', 'deepseek-v4.1-flash', 'deepseek-chat', 'deepseek-reasoner'],
    defaultVisionModel: 'deepseek-v4.1-flash',
    defaultAudioModel: '',
    defaultSubagentModel: 'deepseek-v4.1-flash',
    docHint: 'DeepSeek 官方开放平台（纯文本模型自动委派视觉工具至 visionModel）',
    envVars: ['DEEPSEEK_API_KEY'],
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: true,
      thinkingFormat: 'deepseek',
      requiresReasoningContentOnAssistantMessages: true,
      supportsStrictMode: true,
      maxTokensField: 'max_tokens',
    },
    models: {
      'deepseek-v4-pro': {
        id: 'deepseek-v4-pro',
        name: 'DeepSeek V4 Pro',
        vision: false,
        audio: false,
        reasoning: true,
        contextWindow: 256_000,
        maxTokens: 32768,
        cost: { input: 0.28, output: 0.42, cacheRead: 0.028, cacheWrite: 0.28 },
      },
      'deepseek-v4.1-flash': {
        id: 'deepseek-v4.1-flash',
        name: 'DeepSeek V4.1 Flash',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 256_000,
        maxTokens: 16384,
        cost: { input: 0.14, output: 0.28, cacheRead: 0.014, cacheWrite: 0.14 },
      },
      'deepseek-chat': {
        id: 'deepseek-chat',
        name: 'DeepSeek Chat',
        vision: false,
        audio: false,
        reasoning: false,
        contextWindow: 128_000,
        maxTokens: 16384,
        cost: { input: 0.27, output: 1.1, cacheRead: 0.07, cacheWrite: 0.27 },
      },
      'deepseek-reasoner': {
        id: 'deepseek-reasoner',
        name: 'DeepSeek Reasoner',
        vision: false,
        audio: false,
        reasoning: true,
        contextWindow: 128_000,
        maxTokens: 32768,
        cost: { input: 0.55, output: 2.19, cacheRead: 0.14, cacheWrite: 0.55 },
      },
    },
  },

  zhipu: {
    id: 'zhipu',
    name: '智谱 AI (GLM)',
    badge: '多模态',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-5.4',
    recommendedModels: ['glm-5.4', 'glm-5.3-flash', 'glm-4.5'],
    defaultVisionModel: 'glm-5.4',
    defaultAudioModel: '',
    defaultSubagentModel: 'glm-5.3-flash',
    docHint: '智谱 BigModel OpenAI 兼容接口',
    envVars: ['ZHIPU_API_KEY', 'GLM_API_KEY'],
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: true,
      thinkingFormat: 'zai',
      supportsReasoningEffort: true,
      zaiToolStream: true,
      supportsStrictMode: true,
      maxTokensField: 'max_tokens',
    },
    models: {
      'glm-5.4': {
        id: 'glm-5.4',
        name: 'GLM-5.4',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 200_000,
        maxTokens: 32768,
        cost: { input: 0.5, output: 2.0, cacheRead: 0.1, cacheWrite: 0.5 },
      },
      'glm-5.3-flash': {
        id: 'glm-5.3-flash',
        name: 'GLM-5.3 Flash',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 200_000,
        maxTokens: 16384,
        cost: { input: 0.08, output: 0.32, cacheRead: 0.02, cacheWrite: 0.08 },
      },
    },
  },

  minimax: {
    id: 'minimax',
    name: 'MiniMax',
    badge: '高性价比多模态',
    baseUrl: 'https://api.minimaxi.com/v1',
    defaultModel: 'MiniMax-M4',
    recommendedModels: ['MiniMax-M4', 'MiniMax-M2.5'],
    defaultVisionModel: 'MiniMax-M4',
    defaultAudioModel: '',
    defaultSubagentModel: 'MiniMax-M2.5',
    docHint: 'MiniMax 开放平台 OpenAI 兼容接口',
    envVars: ['MINIMAX_API_KEY'],
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: true,
      thinkingFormat: 'openai',
      supportsReasoningEffort: true,
      supportsStrictMode: false,
      maxTokensField: 'max_tokens',
    },
    models: {
      'MiniMax-M4': {
        id: 'MiniMax-M4',
        name: 'MiniMax M4',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 256_000,
        maxTokens: 24576,
        cost: { input: 0.3, output: 1.2, cacheRead: 0.03, cacheWrite: 0.3 },
      },
      'MiniMax-M2.5': {
        id: 'MiniMax-M2.5',
        name: 'MiniMax M2.5',
        vision: true,
        audio: false,
        reasoning: true,
        contextWindow: 200_000,
        maxTokens: 16384,
        cost: { input: 0.15, output: 0.6, cacheRead: 0.015, cacheWrite: 0.15 },
      },
    },
  },

  custom: {
    id: 'custom',
    name: '自定义 OpenAI 兼容',
    badge: '任意网关',
    baseUrl: '',
    defaultModel: '',
    recommendedModels: [],
    defaultVisionModel: '',
    defaultAudioModel: '',
    defaultSubagentModel: '',
    docHint: '适配 SiliconFlow、OpenRouter、OneAPI、vLLM、Ollama 等兼容端点',
    envVars: ['OPENAI_API_KEY', 'CUSTOM_API_KEY'],
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: true,
      maxTokensField: 'max_tokens',
    },
    models: {},
  },
};

export const PROVIDER_PRESETS: ProviderPreset[] = Object.values(PROVIDER_CONFIGS).map((cfg) => ({
  id: cfg.id,
  name: cfg.name,
  badge: cfg.badge,
  baseUrl: cfg.baseUrl,
  defaultModel: cfg.defaultModel,
  recommendedModels: cfg.recommendedModels,
  defaultVisionModel: cfg.defaultVisionModel,
  defaultAudioModel: cfg.defaultAudioModel,
  defaultSubagentModel: cfg.defaultSubagentModel,
  docHint: cfg.docHint,
}));

export function getProviderConfig(providerId: string): InternalProviderConfig {
  const key = (providerId in PROVIDER_CONFIGS ? providerId : 'custom') as ProviderId;
  return PROVIDER_CONFIGS[key];
}

export function getModelProfile(providerId: ProviderId, modelId: string): ModelProfile {
  const cfg = getProviderConfig(providerId);
  if (cfg.models[modelId]) {
    return cfg.models[modelId];
  }
  // Also search across all presets (e.g. DashScope hosts deepseek-v4-pro / kimi-k3.1-pro / glm-5.4!)
  for (const preset of Object.values(PROVIDER_CONFIGS)) {
    if (preset.models[modelId]) {
      return preset.models[modelId];
    }
  }
  const lower = modelId.toLowerCase();
  const isVision =
    lower.includes('qwen4') ||
    lower.includes('qwen3.8') ||
    lower.includes('qwen3.6') ||
    lower.includes('qwen3.5') ||
    lower.includes('-vl') ||
    lower.includes('omni') ||
    lower.includes('vision') ||
    lower.includes('glm-5') ||
    lower.includes('glm-4.5v') ||
    lower.includes('kimi-k3') ||
    lower.includes('gpt-4o') ||
    lower.includes('gpt-4.1') ||
    lower.includes('claude-3') ||
    lower.includes('claude-4') ||
    lower.includes('gemini');
  const isAudio = lower.includes('omni') || lower.includes('audio');
  const isReasoning =
    lower.includes('qwen4') ||
    lower.includes('qwen3') ||
    lower.includes('reasoner') ||
    lower.includes('r1') ||
    lower.includes('v4') ||
    lower.includes('kimi-k3') ||
    lower.includes('glm-5');

  return {
    id: modelId,
    name: modelId,
    vision: isVision,
    audio: isAudio,
    reasoning: isReasoning,
    contextWindow: lower.includes('qwen4') || lower.includes('qwen3.') ? 1_000_000 : 128_000,
    maxTokens: Math.max(DEFAULT_MIN_MAX_TOKENS, isReasoning ? 24576 : 16384),
    cost: { input: 0.5, output: 1.5, cacheRead: 0.05, cacheWrite: 0.5 },
  };
}
