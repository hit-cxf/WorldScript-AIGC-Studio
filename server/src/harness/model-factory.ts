import {
  createModels,
  createProvider,
  type Model,
  type MutableModels,
  type OpenAICompletionsCompat,
} from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import type { ProviderId, StudioThinkingLevel } from '../types/contract.js';
import { getModelProfile, getProviderConfig } from '../config/providers.js';
import { loadRawSettings, resolveEffectiveApiKey } from '../config/settings.js';

export interface ResolvedModelRuntime {
  models: MutableModels;
  model: Model<'openai-completions'>;
  providerId: ProviderId;
  apiKey: string;
  baseUrl: string;
  thinkingLevel: StudioThinkingLevel;
}

export function buildModelRuntime(overrides?: {
  provider?: ProviderId;
  modelId?: string;
  baseUrl?: string;
  apiKey?: string;
  thinkingLevel?: StudioThinkingLevel;
}): ResolvedModelRuntime {
  const stored = loadRawSettings();
  const providerId: ProviderId = overrides?.provider ?? stored.provider;
  const preset = getProviderConfig(providerId);

  const baseUrl = (
    overrides?.baseUrl?.trim() ||
    (providerId !== stored.provider ? preset.baseUrl : stored.baseUrl) ||
    preset.baseUrl
  ).replace(/\/+$/, '');

  const modelId =
    overrides?.modelId?.trim() ||
    (providerId !== stored.provider ? preset.defaultModel : stored.model) ||
    preset.defaultModel;

  const apiKey = overrides?.apiKey?.trim() || resolveEffectiveApiKey(providerId, stored);
  const thinkingLevel: StudioThinkingLevel = overrides?.thinkingLevel ?? stored.thinkingLevel ?? 'medium';

  const profile = getModelProfile(providerId, modelId);

  // Always enforce safe domestic OpenAI-compatible flags
  const compat: OpenAICompletionsCompat = {
    ...preset.compat,
    supportsDeveloperRole: false,
    supportsStore: false,
    supportsUsageInStreaming: true,
    maxTokensField: 'max_tokens',
  };

  // qwen4-max and reasoning models count reasoning tokens inside max_tokens; enforce >= 16384
  const maxTokens = Math.max(16384, profile.maxTokens);

  const model: Model<'openai-completions'> = {
    id: modelId,
    name: profile.name,
    api: 'openai-completions',
    provider: providerId,
    baseUrl,
    reasoning: profile.reasoning,
    input: profile.vision ? ['text', 'image'] : ['text'],
    inputLimits: profile.vision
      ? {
          images: {
            resize: {
              maxWidth: 1600,
              maxHeight: 1600,
              maxBytes: 3_500_000,
              jpegQuality: 82,
            },
          },
        }
      : undefined,
    cost: {
      input: profile.cost.input,
      output: profile.cost.output,
      cacheRead: profile.cost.cacheRead,
      cacheWrite: profile.cost.cacheWrite,
    },
    contextWindow: profile.contextWindow,
    maxTokens,
    compat,
  };

  const models = createModels();
  models.setProvider(
    createProvider({
      id: providerId,
      name: preset.name,
      baseUrl,
      auth: {
        apiKey: {
          name: `${preset.name} API Key`,
          resolve: async () =>
            apiKey
              ? {
                  auth: { apiKey },
                  source: 'settings',
                }
              : undefined,
        },
      },
      models: [model],
      api: openAICompletionsApi(),
    })
  );

  return {
    models,
    model,
    providerId,
    apiKey,
    baseUrl,
    thinkingLevel,
  };
}
