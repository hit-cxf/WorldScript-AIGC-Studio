import fs from 'node:fs';
import path from 'node:path';
import type {
  AspectRatioOption,
  ProviderId,
  RenderQuality,
  StudioSettings,
  StudioThinkingLevel,
} from '../types/contract.js';
import {
  ensureDir,
  getHomeSettingsFilePath,
  getSettingsFilePath,
} from './paths.js';
import {
  getModelProfile,
  getProviderConfig,
  PROVIDER_PRESETS,
} from './providers.js';

interface StoredSettings {
  provider: ProviderId;
  apiKey: string;
  providerKeys?: Partial<Record<ProviderId, string>>;
  baseUrl: string;
  model: string;
  visionModel: string;
  audioModel: string;
  subagentModel: string;
  thinkingLevel: StudioThinkingLevel;
  defaultPipeline: string;
  defaultAspectRatio: AspectRatioOption;
  renderQuality: RenderQuality;
  concurrency: number;
  playwrightPython?: string;
  demucsPython?: string;
}

const DEFAULT_STORED_SETTINGS: StoredSettings = {
  provider: 'dashscope',
  apiKey: '',
  providerKeys: {},
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  model: 'qwen4-max',
  visionModel: 'qwen4-max',
  audioModel: 'qwen3.5-omni-plus',
  subagentModel: 'qwen4-35b-a3b',
  thinkingLevel: 'medium',
  defaultPipeline: 'papercraft-remix',
  defaultAspectRatio: '16:9',
  renderQuality: 'production',
  concurrency: 2,
};

function resolveExecutableCandidate(candidate?: string): string | undefined {
  const trimmed = candidate?.trim();
  if (!trimmed) return undefined;
  const expanded = trimmed
    .replace(/\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/g, (_m, envName: string, fallback?: string) => {
      return process.env[envName]?.trim() || fallback || '';
    })
    .trim();
  if (!expanded) return undefined;
  if (expanded.includes('/') || expanded.includes('\\')) {
    return fs.existsSync(expanded) ? expanded : undefined;
  }
  return expanded;
}

export function resolvePipelinePython(
  runtimeKey?: string,
  pipelineRuntime?: Record<string, string>
): string {
  const stored = loadRawSettings();
  const candidates: Array<string | undefined> = [];

  if (runtimeKey === 'playwrightPython') {
    candidates.push(process.env.WORLDSCRIPT_PLAYWRIGHT_PYTHON, stored.playwrightPython);
  } else if (runtimeKey === 'demucsPython') {
    candidates.push(process.env.WORLDSCRIPT_DEMUCS_PYTHON, stored.demucsPython);
  }

  if (runtimeKey && pipelineRuntime?.[runtimeKey]) {
    candidates.push(pipelineRuntime[runtimeKey]);
  }

  candidates.push(process.env.WORLDSCRIPT_PYTHON, 'python3');

  for (const candidate of candidates) {
    const resolved = resolveExecutableCandidate(candidate);
    if (resolved) return resolved;
  }
  return 'python3';
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '****';
  const prefix = trimmed.slice(0, Math.min(6, trimmed.length - 4));
  const suffix = trimmed.slice(-3);
  return `${prefix}****${suffix}`;
}

function isMaskedOrEmpty(val: unknown): boolean {
  if (typeof val !== 'string') return true;
  const t = val.trim();
  return t.length === 0 || t.includes('****');
}

function readJsonFileSafe<T>(filePath: string): Partial<T> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as Partial<T>;
  } catch {
    return null;
  }
}

export function loadRawSettings(): StoredSettings {
  const primaryPath = getSettingsFilePath();
  const fallbackPath = getHomeSettingsFilePath();
  const disk =
    readJsonFileSafe<StoredSettings>(primaryPath) ??
    readJsonFileSafe<StoredSettings>(fallbackPath) ??
    {};

  const provider: ProviderId =
    disk.provider && ['dashscope', 'moonshot', 'deepseek', 'zhipu', 'minimax', 'custom'].includes(disk.provider)
      ? disk.provider
      : DEFAULT_STORED_SETTINGS.provider;

  const preset = getProviderConfig(provider);

  return {
    provider,
    apiKey: typeof disk.apiKey === 'string' ? disk.apiKey : '',
    providerKeys: typeof disk.providerKeys === 'object' && disk.providerKeys ? { ...disk.providerKeys } : {},
    baseUrl: typeof disk.baseUrl === 'string' && disk.baseUrl.trim() ? disk.baseUrl.trim() : preset.baseUrl,
    model: typeof disk.model === 'string' && disk.model.trim() ? disk.model.trim() : preset.defaultModel,
    visionModel:
      typeof disk.visionModel === 'string'
        ? disk.visionModel.trim()
        : preset.defaultVisionModel,
    audioModel:
      typeof disk.audioModel === 'string'
        ? disk.audioModel.trim()
        : preset.defaultAudioModel,
    subagentModel:
      typeof disk.subagentModel === 'string' && disk.subagentModel.trim()
        ? disk.subagentModel.trim()
        : preset.defaultSubagentModel || preset.defaultModel,
    thinkingLevel:
      disk.thinkingLevel && ['off', 'low', 'medium', 'high'].includes(disk.thinkingLevel)
        ? disk.thinkingLevel
        : DEFAULT_STORED_SETTINGS.thinkingLevel,
    defaultPipeline:
      typeof disk.defaultPipeline === 'string' && disk.defaultPipeline.trim()
        ? disk.defaultPipeline.trim()
        : DEFAULT_STORED_SETTINGS.defaultPipeline,
    defaultAspectRatio:
      disk.defaultAspectRatio && ['16:9', '9:16', 'both'].includes(disk.defaultAspectRatio)
        ? disk.defaultAspectRatio
        : DEFAULT_STORED_SETTINGS.defaultAspectRatio,
    renderQuality:
      disk.renderQuality && ['draft', 'production'].includes(disk.renderQuality)
        ? disk.renderQuality
        : DEFAULT_STORED_SETTINGS.renderQuality,
    concurrency:
      typeof disk.concurrency === 'number' && Number.isFinite(disk.concurrency)
        ? Math.max(1, Math.min(8, Math.round(disk.concurrency)))
        : DEFAULT_STORED_SETTINGS.concurrency,
    playwrightPython:
      typeof disk.playwrightPython === 'string' && disk.playwrightPython.trim()
        ? disk.playwrightPython.trim()
        : undefined,
    demucsPython:
      typeof disk.demucsPython === 'string' && disk.demucsPython.trim()
        ? disk.demucsPython.trim()
        : undefined,
  };
}

export function resolveEffectiveApiKey(
  providerId?: ProviderId,
  settingsOverride?: StoredSettings
): string {
  const stored = settingsOverride ?? loadRawSettings();
  const targetProvider = providerId ?? stored.provider;

  // 1. Per-provider stored key
  const storedProviderKey = stored.providerKeys?.[targetProvider];
  if (storedProviderKey && !isMaskedOrEmpty(storedProviderKey)) {
    return storedProviderKey.trim();
  }

  // 2. Active top-level stored apiKey (when matching current provider)
  if (targetProvider === stored.provider && stored.apiKey && !isMaskedOrEmpty(stored.apiKey)) {
    return stored.apiKey.trim();
  }

  // 3. Environment variable fallback for provider
  const cfg = getProviderConfig(targetProvider);
  for (const envName of cfg.envVars) {
    const v = process.env[envName];
    if (v && v.trim()) {
      return v.trim();
    }
  }

  // 4. Generic fallback to DASHSCOPE_API_KEY when dashscope URL is used under custom
  if (stored.baseUrl.includes('dashscope.aliyuncs.com') && process.env.DASHSCOPE_API_KEY?.trim()) {
    return process.env.DASHSCOPE_API_KEY.trim();
  }

  return '';
}

export function getSanitizedSettings(): StudioSettings {
  const stored = loadRawSettings();
  const effectiveKey = resolveEffectiveApiKey(stored.provider, stored);
  return {
    provider: stored.provider,
    apiKey: '',
    apiKeyMasked: maskApiKey(effectiveKey),
    apiKeyConfigured: Boolean(effectiveKey),
    baseUrl: stored.baseUrl,
    model: stored.model,
    visionModel: stored.visionModel,
    audioModel: stored.audioModel,
    subagentModel: stored.subagentModel,
    thinkingLevel: stored.thinkingLevel,
    defaultPipeline: stored.defaultPipeline,
    defaultAspectRatio: stored.defaultAspectRatio,
    renderQuality: stored.renderQuality,
    concurrency: stored.concurrency,
    ...(stored.playwrightPython ? { playwrightPython: stored.playwrightPython } : {}),
    ...(stored.demucsPython ? { demucsPython: stored.demucsPython } : {}),
    presets: PROVIDER_PRESETS,
  };
}

export function saveSettings(patch: Partial<StudioSettings>): StudioSettings {
  const current = loadRawSettings();
  const nextProvider: ProviderId =
    patch.provider && ['dashscope', 'moonshot', 'deepseek', 'zhipu', 'minimax', 'custom'].includes(patch.provider)
      ? patch.provider
      : current.provider;

  const providerChanged = nextProvider !== current.provider;
  const preset = getProviderConfig(nextProvider);

  const nextProviderKeys: Partial<Record<ProviderId, string>> = {
    ...(current.providerKeys ?? {}),
  };
  if (current.apiKey && !isMaskedOrEmpty(current.apiKey)) {
    nextProviderKeys[current.provider] = current.apiKey.trim();
  }

  let nextApiKey = providerChanged ? (nextProviderKeys[nextProvider] ?? '') : current.apiKey;
  if (typeof patch.apiKey === 'string' && !isMaskedOrEmpty(patch.apiKey)) {
    nextApiKey = patch.apiKey.trim();
    nextProviderKeys[nextProvider] = nextApiKey;
  }

  const next: StoredSettings = {
    provider: nextProvider,
    apiKey: nextApiKey,
    providerKeys: nextProviderKeys,
    baseUrl:
      typeof patch.baseUrl === 'string' && patch.baseUrl.trim()
        ? patch.baseUrl.trim()
        : providerChanged
          ? preset.baseUrl
          : current.baseUrl,
    model:
      typeof patch.model === 'string' && patch.model.trim()
        ? patch.model.trim()
        : providerChanged
          ? preset.defaultModel
          : current.model,
    visionModel:
      typeof patch.visionModel === 'string'
        ? patch.visionModel.trim()
        : providerChanged
          ? preset.defaultVisionModel
          : current.visionModel,
    audioModel:
      typeof patch.audioModel === 'string'
        ? patch.audioModel.trim()
        : providerChanged
          ? preset.defaultAudioModel
          : current.audioModel,
    subagentModel:
      typeof patch.subagentModel === 'string' && patch.subagentModel.trim()
        ? patch.subagentModel.trim()
        : providerChanged
          ? (preset.defaultSubagentModel || preset.defaultModel)
          : current.subagentModel,
    thinkingLevel:
      patch.thinkingLevel && ['off', 'low', 'medium', 'high'].includes(patch.thinkingLevel)
        ? patch.thinkingLevel
        : current.thinkingLevel,
    defaultPipeline:
      typeof patch.defaultPipeline === 'string' && patch.defaultPipeline.trim()
        ? patch.defaultPipeline.trim()
        : current.defaultPipeline,
    defaultAspectRatio:
      patch.defaultAspectRatio && ['16:9', '9:16', 'both'].includes(patch.defaultAspectRatio)
        ? patch.defaultAspectRatio
        : current.defaultAspectRatio,
    renderQuality:
      patch.renderQuality && ['draft', 'production'].includes(patch.renderQuality)
        ? patch.renderQuality
        : current.renderQuality,
    concurrency:
      typeof patch.concurrency === 'number' && Number.isFinite(patch.concurrency)
        ? Math.max(1, Math.min(8, Math.round(patch.concurrency)))
        : current.concurrency,
    playwrightPython:
      typeof patch.playwrightPython === 'string'
        ? patch.playwrightPython.trim() || undefined
        : current.playwrightPython,
    demucsPython:
      typeof patch.demucsPython === 'string'
        ? patch.demucsPython.trim() || undefined
        : current.demucsPython,
  };

  const filePath = getSettingsFilePath();
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // ignore chmod failure on unsupported filesystems
  }

  return getSanitizedSettings();
}

export async function testSettingsConnection(overrides?: Partial<StudioSettings>): Promise<{
  ok: boolean;
  latencyMs: number;
  modelReturned?: string;
  supportsVision?: boolean;
  error?: string;
}> {
  const stored = loadRawSettings();
  const provider: ProviderId =
    overrides?.provider && ['dashscope', 'moonshot', 'deepseek', 'zhipu', 'minimax', 'custom'].includes(overrides.provider)
      ? overrides.provider
      : stored.provider;
  const preset = getProviderConfig(provider);
  const baseUrl = (overrides?.baseUrl?.trim() || (provider !== stored.provider ? preset.baseUrl : stored.baseUrl)).replace(/\/+$/, '');
  const model = overrides?.model?.trim() || (provider !== stored.provider ? preset.defaultModel : stored.model);
  const apiKey =
    overrides?.apiKey && !isMaskedOrEmpty(overrides.apiKey)
      ? overrides.apiKey.trim()
      : resolveEffectiveApiKey(provider, stored);

  if (!baseUrl) {
    return { ok: false, latencyMs: 0, error: 'Base URL 未配置' };
  }
  if (!model) {
    return { ok: false, latencyMs: 0, error: 'Model ID 未配置' };
  }
  if (!apiKey) {
    return { ok: false, latencyMs: 0, error: 'API Key 未配置（请填写或设置环境变量）' };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: 'Reply with OK only.' },
        { role: 'user', content: 'ping' },
      ],
      max_tokens: 64,
      stream: false,
    };
    if (provider === 'dashscope' || baseUrl.includes('dashscope.aliyuncs.com')) {
      body.enable_thinking = false;
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        latencyMs,
        error: `HTTP ${res.status}: ${errText.slice(0, 300)}`,
      };
    }

    const json = (await res.json()) as { model?: string };
    const profile = getModelProfile(provider, model);
    return {
      ok: true,
      latencyMs,
      modelReturned: json.model || model,
      supportsVision: profile.vision,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
