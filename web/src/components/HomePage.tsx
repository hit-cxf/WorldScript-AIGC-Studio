import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Expand,
  Film,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildFileStreamUrl } from '../api/client';
import type { DemoItem, DemoPipelineGroup, StudioSettings } from '../types/api';
import { formatTimecode } from '../utils/format';
import { BrandLogo, SloganLockup } from './BrandLogo';

interface HomePageProps {
  demoGroups: DemoPipelineGroup[];
  loading: boolean;
  settings: StudioSettings;
  onCreateProject: (preset?: { pipelineId?: string; prompt?: string; title?: string }) => void;
  onOpenSettings: () => void;
  onOpenLightbox: (demo: DemoItem) => void;
}

interface DemoCardProps {
  demo: DemoItem;
  pipelineComingSoon: boolean;
  onOpenLightbox: (demo: DemoItem) => void;
  onUsePipeline: (demo: DemoItem) => void;
}

const DemoCard: React.FC<DemoCardProps> = ({
  demo,
  pipelineComingSoon,
  onOpenLightbox,
  onUsePipeline,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const userPausedRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  const previewUrl = demo.videoUrl16x9
    ? buildFileStreamUrl(demo.videoUrl16x9)
    : demo.videoUrl9x16
      ? buildFileStreamUrl(demo.videoUrl9x16)
      : '';

  const posterUrl = demo.posterUrl ? buildFileStreamUrl(demo.posterUrl) : undefined;
  const canPlayInline = Boolean(previewUrl) && !videoFailed && !demo.isPlaceholder;

  const isVerticalOnly =
    Boolean(demo.videoUrl9x16 && !demo.videoUrl16x9) ||
    (!demo.videoUrl16x9 &&
      Boolean(
        (demo.resolution && /^\s*1080\s*[x×]\s*1920\s*$/i.test(demo.resolution)) ||
          demo.tags.some((t) => t.includes('9:16'))
      ));

  const handleMouseEnter = () => {
    if (!canPlayInline || !videoRef.current || userPausedRef.current) return;
    videoRef.current.muted = isMuted;
    void videoRef.current
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        // autoplay blocked silently
      });
  };

  const handleMouseLeave = () => {
    userPausedRef.current = false;
    if (!videoRef.current) return;
    videoRef.current.pause();
    setIsPlaying(false);
  };

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canPlayInline || !videoRef.current) {
      onOpenLightbox(demo);
      return;
    }
    if (videoRef.current.paused) {
      userPausedRef.current = false;
      void videoRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      userPausedRef.current = true;
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const hasDualAspect = Boolean(demo.videoUrl16x9 && demo.videoUrl9x16);

  return (
    <article
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border transition-all duration-200 ${
        demo.isPlaceholder
          ? 'border-dashed border-white/[0.1] bg-[#14171e]/75 hover:border-[#d4a853]/35'
          : 'border-white/[0.08] bg-[#161920] hover:-translate-y-0.5 hover:border-[#d4a853]/40 hover:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]'
      }`}
    >
      {/* 16:9 Media Stage */}
      <div
        onClick={() => !demo.isPlaceholder && onOpenLightbox(demo)}
        className={`relative aspect-video w-full overflow-hidden ${
          isVerticalOnly ? 'bg-[#0a0c10]' : 'bg-[#0c0e13]'
        } ${demo.isPlaceholder ? '' : 'cursor-pointer'}`}
      >
        {canPlayInline ? (
          <video
            ref={videoRef}
            src={previewUrl}
            poster={posterUrl}
            muted={isMuted}
            loop
            playsInline
            preload="metadata"
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => setVideoFailed(true)}
            className={
              isVerticalOnly
                ? 'h-full w-full bg-[#0a0c10] object-contain transition-transform duration-500 group-hover:scale-[1.02]'
                : 'h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]'
            }
          />
        ) : (
          <div
            className={`studio-grain relative flex h-full w-full flex-col justify-between bg-gradient-to-br px-5 pt-4 ${
              demo.isPlaceholder ? 'pb-5' : 'pb-14'
            } ${demo.accentGradient || 'from-[#e04f3e]/30 via-[#1d2029] to-[#12151b]'}`}
          >
            {/* Decorative papercraft fold accent */}
            <div className="pointer-events-none absolute -right-10 -bottom-10 h-40 w-40 rotate-12 rounded-2xl border border-white/[0.08] bg-white/[0.03]" />
            <div className="pointer-events-none absolute -right-5 -bottom-5 h-32 w-32 rotate-6 rounded-2xl border border-[#d4a853]/15 bg-[#d4a853]/[0.04]" />

            <div className="relative z-10 flex items-center justify-between">
              {demo.isPlaceholder ? (
                <>
                  <span className="rounded-md border border-white/[0.12] bg-black/35 px-2 py-0.5 text-[10.5px] font-medium text-[#ebe6dc] backdrop-blur-sm">
                    {demo.style}
                  </span>
                  <span className="rounded-full border border-[#d4a853]/35 bg-[#d4a853]/15 px-2 py-0.5 text-[10px] font-medium text-[#ebca7f]">
                    即将开放
                  </span>
                </>
              ) : (
                <span className="h-5" />
              )}
            </div>

            <div className="relative z-10">
              <div className="font-serif text-[18px] leading-snug font-semibold tracking-wide text-[#f7f2e8] drop-shadow">
                {demo.title}
              </div>
              {demo.highlights && demo.highlights.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {demo.highlights.slice(0, 2).map((h) => (
                    <span
                      key={h}
                      className="rounded bg-black/35 px-1.5 py-0.5 text-[10px] text-[#d9d2c6] backdrop-blur-sm"
                    >
                      {h}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Gradient vignette on video */}
        {canPlayInline && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35" />
        )}

        {/* Top Floating Badges */}
        {!demo.isPlaceholder && (
          <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
            <span className="rounded-md border border-white/[0.14] bg-black/55 px-2 py-0.5 text-[10.5px] font-medium text-[#f5f0e6] backdrop-blur-md">
              {demo.style}
            </span>
            <div className="flex items-center gap-1.5">
              {hasDualAspect ? (
                <span className="rounded-md border border-[#d4a853]/35 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-[#ebca7f] backdrop-blur-md">
                  16:9 · 9:16
                </span>
              ) : isVerticalOnly ? (
                <span className="rounded-md border border-[#4ea88a]/35 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-[#7ad3b5] backdrop-blur-md">
                  9:16 竖屏
                </span>
              ) : null}
              {demo.durationSec > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10.5px] text-[#ebe6dc] backdrop-blur-md">
                  <Clock className="h-2.5 w-2.5 text-[#d4a853]" />
                  {formatTimecode(demo.durationSec)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Inline Playback Controls Overlay */}
        {!demo.isPlaceholder && (
          <div className="absolute right-3 bottom-3 left-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                title={isPlaying ? '暂停预览' : '行内播放预览'}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.18] bg-black/65 text-white backdrop-blur-md transition-all hover:scale-105 hover:bg-[#e04f3e]"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
                )}
              </button>

              {canPlayInline && (
                <button
                  type="button"
                  onClick={toggleMute}
                  title={isMuted ? '开启声音' : '静音'}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.15] bg-black/60 text-[#ebe6dc] backdrop-blur-md transition-colors hover:bg-white/[0.16]"
                >
                  {isMuted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#d4a853]" />
                  )}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLightbox(demo);
              }}
              title="放大灯箱播放"
              className="inline-flex items-center gap-1 rounded-full border border-white/[0.15] bg-black/65 px-2.5 py-1 text-[11px] font-medium text-[#f5f0e6] backdrop-blur-md transition-colors hover:border-[#d4a853]/60 hover:bg-black/85"
            >
              <Expand className="h-3 w-3 text-[#d4a853]" />
              放大观看
            </button>
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <h3 className="line-clamp-1 text-[14.5px] font-semibold text-[#f5f0e6] transition-colors group-hover:text-white">
            {demo.title}
          </h3>
          <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#969086]">
            {demo.subtitle}
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {demo.tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] text-[#aba599]"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3">
          {demo.isPlaceholder || pipelineComingSoon ? (
            <>
              {!demo.isPlaceholder && previewUrl ? (
                <button
                  type="button"
                  onClick={() => onOpenLightbox(demo)}
                  className="inline-flex items-center gap-1 text-[12px] text-[#a59f94] transition-colors hover:text-[#f5f0e6]"
                >
                  <Film className="h-3.5 w-3.5" />
                  预览样片
                </button>
              ) : (
                <span className="text-[11.5px] text-[#837e75]">
                  插件槽位 · <code className="font-mono text-[#a59f94]">pipelines/{demo.pipelineId}</code>
                </span>
              )}
              <span className="rounded-md border border-[#d4a853]/30 bg-[#d4a853]/10 px-2.5 py-1 text-[11px] font-medium text-[#e6c173]">
                管线即将开放
              </span>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenLightbox(demo)}
                className="inline-flex items-center gap-1 text-[12px] text-[#a59f94] transition-colors hover:text-[#f5f0e6]"
              >
                <Film className="h-3.5 w-3.5" />
                查看成片
              </button>
              <button
                type="button"
                onClick={() => onUsePipeline(demo)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e04f3e]/40 bg-[#e04f3e]/14 px-3 py-1.5 text-[12px] font-medium text-[#f79488] transition-all hover:bg-[#e04f3e] hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                用同款管线创作
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
};

export const HomePage: React.FC<HomePageProps> = ({
  demoGroups,
  loading,
  settings,
  onCreateProject,
  onOpenSettings,
  onOpenLightbox,
}) => {
  const [heroReplayKey, setHeroReplayKey] = useState(0);
  const [replaySpinning, setReplaySpinning] = useState(false);

  const handleReplayHero = () => {
    setHeroReplayKey((k) => k + 1);
    setReplaySpinning(true);
    window.setTimeout(() => setReplaySpinning(false), 420);
  };

  const handleUseDemoPipeline = (demo: DemoItem) => {
    onCreateProject({
      pipelineId: demo.pipelineId,
      prompt: demo.promptTemplate,
      title: '',
    });
  };

  return (
    <div className="h-full flex-1 overflow-y-auto bg-[#0f1115]">
      <div className="mx-auto max-w-[1340px] px-6 py-7 lg:px-10">
        {/* Studio Hero Banner */}
        <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#191d26] via-[#14171f] to-[#111319] p-6 lg:p-8">
          <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#e04f3e]/14 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#d4a853]/10 blur-3xl" />

          <div className="relative z-10 flex flex-col justify-between gap-6 xl:flex-row xl:items-end">
            <div className="min-w-0 flex-1 max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#d4a853]/30 bg-[#d4a853]/10 px-3 py-1 text-[11.5px] font-medium text-[#e8c374]">
                <Sparkles className="h-3.5 w-3.5" />
                国产大模型驱动 · 极速低成本多智能体视频创作工作室
              </div>
              <div className="mt-4 flex items-center gap-4">
                <BrandLogo
                  key={`hero-logo-${heroReplayKey}`}
                  size={54}
                  intro
                  className="shrink-0"
                />
                <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <SloganLockup
                    key={`hero-slogan-${heroReplayKey}`}
                    variant="hero"
                    intro
                  />
                  <button
                    type="button"
                    onClick={handleReplayHero}
                    title="重播 <|> 展开与 word → world 光标动效"
                    aria-label="重播品牌动效"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#9b958b] transition-all hover:border-[#d4a853]/45 hover:bg-[#d4a853]/12 hover:text-[#f0cc82] active:scale-95"
                  >
                    <RotateCcw
                      className={`h-3.5 w-3.5 transition-transform duration-300 ${
                        replaySpinning ? '-rotate-180 text-[#ff6b57]' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>
              <p className="mt-3.5 max-w-2xl text-[13.5px] leading-relaxed text-[#a8a296]">
                以自然语言与代码为笔，低成本编排完整视听世界——融合多智能体调度、yt-dlp 智能搜片、Demucs 人声提纯、3D 纸艺立体书渲染与可视化审片批注。
                当前接入 <span className="font-mono text-[#ebca7f]">{settings.model || 'qwen4-max'}</span>，支持多轮定向外科手术式精修。
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onCreateProject({ pipelineId: 'papercraft-remix' })}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] px-5 py-2.5 text-[13.5px] font-medium text-white shadow-[0_10px_26px_-10px_rgba(224,79,62,0.9)] transition-all hover:brightness-110 active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" />
                新建立体书混剪项目
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.11] bg-white/[0.04] px-4 py-2.5 text-[13px] font-medium text-[#dfd9ce] transition-colors hover:border-[#d4a853]/45 hover:bg-white/[0.07]"
              >
                <Settings className="h-4 w-4 text-[#d4a853]" />
                配置模型与 API
              </button>
            </div>
          </div>
        </section>

        {/* Pipeline Showcase Rows */}
        <div className="mt-8 space-y-10 pb-10">
          {loading ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-[320px] animate-pulse rounded-2xl border border-white/[0.06] bg-[#161920]"
                />
              ))}
            </div>
          ) : (
            demoGroups.map((group) => (
              <section key={group.pipelineId} className="space-y-4">
                {/* Row Header */}
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <Layers
                        className={`h-4 w-4 ${
                          group.status === 'active' ? 'text-[#e04f3e]' : 'text-[#d4a853]'
                        }`}
                      />
                      <h2 className="text-[18px] font-semibold tracking-tight text-[#f7f2e8]">
                        {group.pipelineName}
                        <span className="ml-2 font-mono text-[13px] font-normal text-[#8b857b]">
                          · {group.pipelineEnglishName}
                        </span>
                      </h2>
                      {group.badge && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-medium ${
                            group.status === 'active'
                              ? 'border border-[#4ea88a]/30 bg-[#4ea88a]/12 text-[#6ec9aa]'
                              : 'border border-[#d4a853]/30 bg-[#d4a853]/12 text-[#e6c173]'
                          }`}
                        >
                          {group.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[12.5px] text-[#8f897f]">
                      {group.pipelineDescription}
                    </p>
                  </div>

                  {group.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onCreateProject({ pipelineId: group.pipelineId })}
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#e7bd6d] transition-colors hover:text-[#f5d590]"
                    >
                      立即进入此管线创作
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Horizontal Row of Demos for This Pipeline */}
                <div
                  className={`grid gap-5 ${
                    group.demos.length <= 2
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                  }`}
                >
                  {group.demos.map((demo) => (
                    <DemoCard
                      key={demo.id}
                      demo={demo}
                      pipelineComingSoon={group.status === 'coming_soon'}
                      onOpenLightbox={onOpenLightbox}
                      onUsePipeline={handleUseDemoPipeline}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
