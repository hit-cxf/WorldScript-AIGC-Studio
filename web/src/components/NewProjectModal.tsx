import React, { useEffect, useState } from 'react';
import { Layers, Sparkles, X } from 'lucide-react';
import type { AspectRatioOption, PipelineDefinition } from '../types/api';

interface NewProjectModalProps {
  open: boolean;
  pipelines: PipelineDefinition[];
  defaultPipelineId?: string;
  defaultPrompt?: string;
  defaultTitle?: string;
  defaultAspectRatio?: AspectRatioOption;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    pipelineId: string;
    aspectRatio: AspectRatioOption;
    stylePreset?: string;
    initialPrompt?: string;
  }) => Promise<void>;
}

const ASPECT_OPTIONS: Array<{ value: AspectRatioOption; label: string; desc: string }> = [
  { value: 'both', label: '双画幅 16:9 + 9:16', desc: '一次渲染横竖双版（推荐）' },
  { value: '16:9', label: '16:9 横屏长卷', desc: 'B站 / YouTube 电影感宽幅' },
  { value: '9:16', label: '9:16 竖屏立轴', desc: '抖音 / 小红书 / 视频号原生' },
];

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  open,
  pipelines,
  defaultPipelineId = 'papercraft-remix',
  defaultPrompt = '',
  defaultTitle = '',
  defaultAspectRatio = 'both',
  onClose,
  onCreate,
}) => {
  const [pipelineId, setPipelineId] = useState(defaultPipelineId);
  const [title, setTitle] = useState(defaultTitle);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(defaultAspectRatio);
  const [selectedStyle, setSelectedStyle] = useState<string>('');
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPipelineId(defaultPipelineId || 'papercraft-remix');
      setTitle(defaultTitle);
      setAspectRatio(defaultAspectRatio || 'both');
      setPrompt(defaultPrompt);
      setSelectedStyle('');
      setError(null);
    }
  }, [open, defaultPipelineId, defaultPrompt, defaultTitle, defaultAspectRatio]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectedPipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle =
      title.trim() || `${selectedPipeline?.name ?? '立体书'} · 新创作 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
    const styleNote = selectedStyle ? `\n\n[视觉风格预设: ${selectedStyle}]` : '';
    const finalPrompt = prompt.trim() ? `${prompt.trim()}${styleNote}` : undefined;

    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        title: finalTitle,
        pipelineId,
        aspectRatio,
        stylePreset: selectedStyle || undefined,
        initialPrompt: finalPrompt,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建项目失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[600px] overflow-hidden rounded-2xl border border-white/[0.1] bg-[#161920] shadow-[0_28px_80px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e04f3e]/18 text-[#ee6d5e]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#f5f0e6]">新建创作项目</h2>
              <p className="text-[11.5px] text-[#8d887e]">
                选择视频生产管线与画幅，立即进入多智能体对话工作区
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 p-6">
          {/* Pipeline Selector */}
          <div>
            <label className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[#cfc9bd]">
              <Layers className="h-3.5 w-3.5 text-[#d4a853]" />
              选择创作管线
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {pipelines.map((p) => {
                const disabled = p.status === 'coming_soon';
                const active = p.id === pipelineId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setPipelineId(p.id)}
                    className={`relative rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-[#e04f3e]/70 bg-[#e04f3e]/12 ring-1 ring-[#e04f3e]/35'
                        : disabled
                          ? 'cursor-not-allowed border-white/[0.05] bg-white/[0.015] opacity-50'
                          : 'border-white/[0.08] bg-[#13161c] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[13px] font-semibold text-[#f5f0e6]">{p.name}</span>
                      {disabled ? (
                        <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[9.5px] text-[#9b968c]">
                          即将上线
                        </span>
                      ) : (
                        <span className="rounded bg-[#4ea88a]/15 px-1.5 py-0.5 text-[9.5px] text-[#66c2a3]">
                          已就绪
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#8d887e]">
                      {p.englishName}
                    </div>
                    {p.estimatedCost && (
                      <div className="mt-2 text-[10.5px] text-[#d4a853]">
                        {p.estimatedTime} · {p.estimatedCost}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Project Title */}
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
              项目标题
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：《李白行路难 · 盛唐丹青立体长卷》"
              className="w-full rounded-xl border border-white/[0.1] bg-[#0f1115] px-3.5 py-2.5 text-[13px] text-[#f5f0e6] placeholder-[#5e5a52] outline-none transition-colors focus:border-[#d4a853]/60"
            />
          </div>

          {/* Aspect Ratio */}
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
              输出画幅
            </label>
            <div className="grid grid-cols-3 gap-2">
              {ASPECT_OPTIONS.map((opt) => {
                const active = aspectRatio === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setAspectRatio(opt.value)}
                    className={`rounded-xl border px-3 py-2 text-left transition-all ${
                      active
                        ? 'border-[#d4a853]/70 bg-[#d4a853]/12 text-[#f5f0e6]'
                        : 'border-white/[0.08] bg-[#13161c] text-[#a59f94] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-[12px] font-medium">{opt.label}</div>
                    <div className="mt-0.5 text-[10px] text-[#847f75]">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Style Preset Chips */}
          {selectedPipeline?.stylePresets && selectedPipeline.stylePresets.length > 0 && (
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
                美术预设（可选）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {selectedPipeline.stylePresets.map((preset) => {
                  const active = selectedStyle === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedStyle(active ? '' : preset.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] transition-all ${
                        active
                          ? 'border-[#d4a853] bg-[#d4a853]/18 text-[#f7f2e8]'
                          : 'border-white/[0.08] bg-[#13161c] text-[#a9a398] hover:border-white/[0.18]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: preset.swatch }}
                      />
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Initial Prompt */}
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[#cfc9bd]">
              创作需求 / 首轮指令（可选，留空直接进入空会话）
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述你想创作的人物、主题、情绪节奏、希望引用的影视/访谈片段，或直接留空在对话框沟通……"
              className="w-full resize-none rounded-xl border border-white/[0.1] bg-[#0f1115] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#f5f0e6] placeholder-[#5e5a52] outline-none transition-colors focus:border-[#d4a853]/60"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300">
              {error}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.07] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/[0.09] px-4 py-2 text-[13px] text-[#b4aea2] transition-colors hover:bg-white/[0.05] hover:text-[#f5f0e6]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] px-5 py-2 text-[13px] font-medium text-white shadow-[0_8px_20px_-8px_rgba(224,79,62,0.85)] transition-all hover:brightness-110 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {submitting ? '正在创建…' : '创建并进入创作'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
