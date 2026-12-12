import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Save,
  Sliders,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { PROVIDER_PRESETS } from '../data/presets';
import type {
  AspectRatioOption,
  ProviderId,
  RenderQuality,
  SettingsTestResult,
  StudioSettings,
} from '../types/api';

interface SettingsModalProps {
  open: boolean;
  settings: StudioSettings;
  backendOnline: boolean;
  onClose: () => void;
  onSave: (next: Partial<StudioSettings>) => Promise<StudioSettings>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  backendOnline,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<StudioSettings>(settings);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<SettingsTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setShowKey(false);
      setSavedNotice(false);
      setTestResult(null);
      setError(null);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const presets =
    settings.presets && settings.presets.length > 0 ? settings.presets : PROVIDER_PRESETS;
  const activePreset = presets.find((p) => p.id === draft.provider) ?? presets[0];
  const isCurrentProviderConfigured =
    draft.provider === settings.provider &&
    Boolean(settings.apiKeyConfigured ?? settings.apiKeySet);

  const handleSelectProvider = (providerId: ProviderId) => {
    const preset = presets.find((p) => p.id === providerId);
    if (!preset) return;
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      provider: providerId,
      apiKey: providerId === prev.provider ? prev.apiKey : '',
      baseUrl: preset.baseUrl,
      model: preset.defaultModel,
      visionModel: preset.defaultVisionModel,
      audioModel: preset.defaultAudioModel,
      subagentModel:
        providerId === 'dashscope'
          ? 'qwen4-35b-a3b'
          : preset.recommendedModels[1] ?? preset.defaultModel,
    }));
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    setError(null);
    try {
      const res = await apiClient.testSettingsConnection({
        provider: draft.provider,
        apiKey: draft.apiKey.trim() || undefined,
        baseUrl: draft.baseUrl.trim(),
        model: draft.model.trim(),
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        error: err instanceof Error ? err.message : '连接探测失败',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const payload: Partial<StudioSettings> = {
        provider: draft.provider,
        baseUrl: draft.baseUrl.trim(),
        model: draft.model.trim(),
        visionModel: draft.visionModel.trim(),
        audioModel: draft.audioModel.trim(),
        subagentModel: draft.subagentModel?.trim() || undefined,
        thinkingLevel: draft.thinkingLevel || 'medium',
        defaultPipeline: draft.defaultPipeline,
        defaultAspectRatio: draft.defaultAspectRatio,
        renderQuality: draft.renderQuality,
        concurrency: draft.concurrency,
      };
      if (draft.apiKey.trim() && !draft.apiKey.includes('****')) {
        payload.apiKey = draft.apiKey.trim();
      }
      await onSave(payload);
      setSavedNotice(true);
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-[700px] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#161920] shadow-[0_28px_80px_rgba(0,0,0,0.8)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d4a853]/18 text-[#e2bb6e]">
              <Sliders className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#f5f0e6]">WorldScript · 我思 — 模型与系统设置</h2>
              <p className="text-[11.5px] text-[#8d887e]">
                原生适配国产高性价比大模型，支持任意 OpenAI-Compatible 接口
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="关闭 (Esc)"
            className="rounded-lg p-1.5 text-[#8d887e] transition-colors hover:bg-white/[0.06] hover:text-[#f5f0e6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="studio-settings-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6"
        >
          {/* Provider Presets */}
          <div>
            <label className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[#cfc9bd]">
              <Cpu className="h-3.5 w-3.5 text-[#d4a853]" />
              模型服务商预设
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {presets.map((preset) => {
                const active = draft.provider === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectProvider(preset.id)}
                    className={`rounded-xl border p-2.5 text-left transition-all ${
                      active
                        ? 'border-[#e04f3e]/70 bg-[#e04f3e]/12 ring-1 ring-[#e04f3e]/30'
                        : 'border-white/[0.08] bg-[#13161c] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-[12.5px] font-semibold text-[#f5f0e6]">{preset.name}</div>
                    <div className="mt-0.5 text-[10.5px] text-[#c7a258]">{preset.badge}</div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-[#888277]">{activePreset.docHint}</p>
          </div>

          {/* API Key & Base URL */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-[12px] font-medium text-[#cfc9bd]">
                  <KeyRound className="h-3.5 w-3.5 text-[#d4a853]" />
                  API Key
                </label>
                {isCurrentProviderConfigured && !draft.apiKey && (
                  <span className="rounded bg-[#4ea88a]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#66c2a3]">
                    已配置 {settings.apiKeyMasked ? `(${settings.apiKeyMasked})` : ''}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={draft.apiKey}
                  onChange={(e) => setDraft((p) => ({ ...p, apiKey: e.target.value }))}
                  placeholder={
                    isCurrentProviderConfigured
                      ? '留空保持服务端密钥，或输入新密钥覆盖'
                      : '输入此服务商的 API Key'
                  }
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] py-2.5 pr-10 pl-3.5 font-mono text-[12.5px] text-[#f5f0e6] placeholder-[#5e5a52] outline-none focus:border-[#d4a853]/60"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  title={showKey ? '隐藏密钥' : '显示密钥'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#8d887e] hover:text-[#ebe6dc]"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                Base URL
              </label>
              <input
                type="url"
                value={draft.baseUrl}
                onChange={(e) => setDraft((p) => ({ ...p, baseUrl: e.target.value }))}
                placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
                className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3.5 py-2.5 font-mono text-[12px] text-[#f5f0e6] placeholder-[#5e5a52] outline-none focus:border-[#d4a853]/60"
              />
            </div>
          </div>

          {/* Models Grid */}
          <div className="space-y-3.5 rounded-xl border border-white/[0.07] bg-[#13161c] p-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                  主控 Agent 模型 (Main Model)
                </label>
                <input
                  type="text"
                  value={draft.model}
                  onChange={(e) => setDraft((p) => ({ ...p, model: e.target.value }))}
                  placeholder="qwen4-max"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3.5 py-2 font-mono text-[12.5px] text-[#f5f0e6] outline-none focus:border-[#d4a853]/60"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                  子智能体模型 (Subagent Model)
                </label>
                <input
                  type="text"
                  value={draft.subagentModel ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, subagentModel: e.target.value }))}
                  placeholder="qwen4-35b-a3b"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3.5 py-2 font-mono text-[12.5px] text-[#f5f0e6] placeholder-[#5e5a52] outline-none focus:border-[#d4a853]/60"
                />
              </div>
            </div>

            {activePreset.recommendedModels.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-[#7c776e]">快速切换主模型:</span>
                {activePreset.recommendedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, model: m }))}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                      draft.model === m
                        ? 'border-[#d4a853]/70 bg-[#d4a853]/15 text-[#f0cc82]'
                        : 'border-white/[0.08] bg-white/[0.03] text-[#a29c91] hover:text-[#ebe6dc]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                  视觉审查模型 (Vision QA Helper)
                </label>
                <input
                  type="text"
                  value={draft.visionModel}
                  onChange={(e) => setDraft((p) => ({ ...p, visionModel: e.target.value }))}
                  placeholder="qwen4-max"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3 py-2 font-mono text-[12px] text-[#f5f0e6] placeholder-[#5e5a52] outline-none focus:border-[#d4a853]/60"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                  音频听审模型 (Audio QA Helper)
                </label>
                <input
                  type="text"
                  value={draft.audioModel}
                  onChange={(e) => setDraft((p) => ({ ...p, audioModel: e.target.value }))}
                  placeholder="qwen3.5-omni-plus"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3 py-2 font-mono text-[12px] text-[#f5f0e6] placeholder-[#5e5a52] outline-none focus:border-[#d4a853]/60"
                />
              </div>
            </div>
          </div>

          {/* Render Quality & Concurrency */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                默认渲染质量
              </label>
              <select
                value={draft.renderQuality}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, renderQuality: e.target.value as RenderQuality }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3 py-2.5 text-[12.5px] text-[#f5f0e6] outline-none focus:border-[#d4a853]/60"
              >
                <option value="production">生产母带 (1080p · 30fps)</option>
                <option value="draft">极速草稿 (720p · 24fps)</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                默认输出画幅
              </label>
              <select
                value={draft.defaultAspectRatio}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    defaultAspectRatio: e.target.value as AspectRatioOption,
                  }))
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3 py-2.5 text-[12.5px] text-[#f5f0e6] outline-none focus:border-[#d4a853]/60"
              >
                <option value="both">双画幅 16:9 + 9:16</option>
                <option value="16:9">16:9 横屏</option>
                <option value="9:16">9:16 竖屏</option>
              </select>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-[#cfc9bd]">
                <span>子任务并发数</span>
                <span className="font-mono text-[#d4a853]">{draft.concurrency}</span>
              </div>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={draft.concurrency}
                onChange={(e) => setDraft((p) => ({ ...p, concurrency: Number(e.target.value) }))}
                className="mt-2.5 w-full accent-[#e04f3e]"
              />
            </div>
          </div>

          {testResult && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-[12px] ${
                testResult.ok
                  ? 'border-[#4ea88a]/35 bg-[#4ea88a]/12 text-[#7ad3b5]'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
              }`}
            >
              {testResult.ok ? (
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    连通成功 · 模型 <code className="font-mono">{testResult.modelReturned || draft.model}</code>
                    {typeof testResult.latencyMs === 'number' ? ` · 延迟 ${testResult.latencyMs}ms` : ''}
                    {testResult.supportsVision ? ' · 支持原生视觉' : ''}
                  </span>
                </div>
              ) : (
                <span>探测失败：{testResult.error || '请检查 API Key / Base URL'}</span>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">
              {error}
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-[#4ea88a]/35 bg-[#4ea88a]/12 px-3 py-2 text-[12px] text-[#7ad3b5]">
              <CheckCircle2 className="h-4 w-4" />
              设置已保存到服务端
            </div>
          )}
        </form>

        {/* Sticky Modal Footer (never clipped on banner expansion) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.07] bg-[#14171e] px-6 py-4">
          <button
            type="button"
            disabled={!backendOnline || testing}
            onClick={() => void handleTestConnection()}
            title={backendOnline ? '向当前模型端点发送 1-token 探测请求' : '启动后端后可测试连通性'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-[12.5px] text-[#dfd8cc] transition-colors hover:border-[#d4a853]/50 hover:text-white disabled:opacity-45"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d4a853]" />
            ) : (
              <Activity className="h-3.5 w-3.5 text-[#d4a853]" />
            )}
            测试模型连通性
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.09] px-4 py-2 text-[13px] text-[#b4aea2] transition-colors hover:bg-white/[0.05] hover:text-[#f5f0e6]"
            >
              取消
            </button>
            <button
              type="submit"
              form="studio-settings-form"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] px-5 py-2 text-[13px] font-medium text-white shadow-[0_8px_20px_-8px_rgba(224,79,62,0.85)] transition-all hover:brightness-110 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? '保存中…' : '保存配置'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
