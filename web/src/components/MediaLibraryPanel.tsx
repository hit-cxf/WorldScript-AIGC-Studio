import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Layers,
  Music2,
  Pause,
  Play,
  Quote,
  RotateCcw,
  Search,
  Sparkles,
  Video,
} from 'lucide-react';
import { buildFileStreamUrl } from '../api/client';
import type { ClipStatus, MediaClipItem, MediaSourceGroup } from '../types/api';
import { formatTimecode, isUnplayableMovPath } from '../utils/format';

interface MediaLibraryPanelProps {
  sources: MediaSourceGroup[];
  onOpenFile: (path: string, name?: string) => void;
}

const CLIP_STATUS_META: Record<
  ClipStatus,
  { label: string; className: string }
> = {
  downloaded: {
    label: '已下载',
    className: 'border-sky-400/35 bg-sky-500/15 text-sky-300',
  },
  purified: {
    label: 'Demucs 提纯',
    className: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300',
  },
  stylized: {
    label: '已风格化',
    className: 'border-[#d4a853]/40 bg-[#d4a853]/15 text-[#ebca7f]',
  },
  mounted: {
    label: '已装裱入卷',
    className: 'border-[#e04f3e]/45 bg-[#e04f3e]/15 text-[#f5978b]',
  },
  discarded: {
    label: '未选用',
    className: 'border-white/[0.1] bg-white/[0.04] text-[#8d887e]',
  },
};

const PLATFORM_META: Record<MediaSourceGroup['platform'], { label: string; color: string }> = {
  youtube: { label: 'YouTube', color: 'text-rose-300 bg-rose-500/15 border-rose-500/30' },
  bilibili: { label: 'Bilibili', color: 'text-sky-300 bg-sky-500/15 border-sky-500/30' },
  local: { label: '本地素材', color: 'text-[#ebca7f] bg-[#d4a853]/15 border-[#d4a853]/30' },
  other: { label: '网络源', color: 'text-[#b7b1a6] bg-white/[0.06] border-white/[0.1]' },
};

const CURATED_STATUSES = new Set<ClipStatus>(['mounted', 'stylized', 'purified']);
const CURATED_PRIORITY: Record<ClipStatus, number> = {
  mounted: 0,
  stylized: 1,
  purified: 2,
  downloaded: 3,
  discarded: 4,
};

interface ResolvedClipMedia {
  streamUrl: string;
  previewOpenPath: string;
  renderAsAudio: boolean;
  usedRawFallback: boolean;
  originalIsMov: boolean;
}

function resolvePlayableClipMedia(
  clip: MediaClipItem,
  source: MediaSourceGroup
): ResolvedClipMedia {
  const isAudioSource = source.type === 'audio';
  const originalIsMov = isUnplayableMovPath(clip.filePath);

  const pickFirstPlayable = (candidates: Array<{ val?: string; isRaw?: boolean; asAudio?: boolean }>) => {
    for (const c of candidates) {
      if (c.val && !isUnplayableMovPath(c.val)) {
        return c;
      }
    }
    return null;
  };

  // Prefer backend-provided playable streamUrl/playablePath/previewPath; never feed .mov into Chrome <video>
  const chosen = originalIsMov
    ? pickFirstPlayable([
        { val: clip.streamUrl, isRaw: true },
        { val: clip.playablePath, isRaw: true },
        { val: clip.previewPath, isRaw: true },
        { val: clip.rawPath, isRaw: true },
        { val: source.localPath, isRaw: true },
        { val: clip.audioPath, isRaw: false, asAudio: true },
      ])
    : pickFirstPlayable([
        { val: clip.streamUrl },
        { val: clip.playablePath },
        { val: clip.previewPath },
        { val: clip.filePath },
        { val: clip.rawPath, isRaw: true },
        { val: source.localPath, isRaw: true },
        { val: clip.audioPath, asAudio: true },
      ]);

  const previewOpenPath = originalIsMov
    ? clip.playablePath || clip.previewPath || clip.rawPath || source.localPath || clip.filePath
    : clip.filePath || clip.playablePath || clip.rawPath || source.localPath || '';

  return {
    streamUrl: chosen?.val ? buildFileStreamUrl(chosen.val) : '',
    previewOpenPath,
    renderAsAudio: isAudioSource || Boolean(chosen?.asAudio),
    usedRawFallback: Boolean(originalIsMov && chosen?.isRaw),
    originalIsMov,
  };
}

interface InlineClipPlayerProps {
  clip: MediaClipItem;
  resolved: ResolvedClipMedia;
  onOpenFile: (path: string, name?: string) => void;
}

const InlineClipPlayer: React.FC<InlineClipPlayerProps> = ({ clip, resolved, onOpenFile }) => {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const hasSeekedRef = useRef(false);
  const autoPausedAtEndRef = useRef(false);
  const [mediaError, setMediaError] = useState(false);
  const [jumpedToSec, setJumpedToSec] = useState<number | null>(null);
  const [pausedAtEnd, setPausedAtEnd] = useState(false);

  const segDur = clip.endSec > clip.startSec ? clip.endSec - clip.startSec : 0;

  const seekAndPlayIfReady = (el: HTMLMediaElement) => {
    const dur = el.duration;
    const shouldSeek =
      clip.startSec > 0 &&
      Number.isFinite(dur) &&
      dur > 0 &&
      clip.startSec < dur - 0.5 &&
      (segDur <= 0 || dur > segDur + 1.5);

    if (shouldSeek && !hasSeekedRef.current) {
      hasSeekedRef.current = true;
      autoPausedAtEndRef.current = false;
      setPausedAtEnd(false);
      el.currentTime = clip.startSec;
      setJumpedToSec(clip.startSec);
    }
    void el.play().catch(() => {
      // autoplay might be blocked if browser requires direct gesture; native controls remain active
    });
  };

  useEffect(() => {
    hasSeekedRef.current = false;
    autoPausedAtEndRef.current = false;
    setMediaError(false);
    setJumpedToSec(null);
    setPausedAtEnd(false);

    const el = mediaRef.current;
    if (el && el.readyState >= 1) {
      seekAndPlayIfReady(el);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved.streamUrl, clip.clipId, clip.startSec, clip.endSec]);

  const handleTimeUpdate = (el: HTMLMediaElement) => {
    if (
      jumpedToSec !== null &&
      clip.endSec > clip.startSec &&
      !autoPausedAtEndRef.current &&
      el.currentTime >= clip.endSec
    ) {
      autoPausedAtEndRef.current = true;
      el.pause();
      setPausedAtEnd(true);
    }
  };

  const handleReplaySegment = () => {
    const el = mediaRef.current;
    if (!el) return;
    autoPausedAtEndRef.current = false;
    setPausedAtEnd(false);
    el.currentTime = jumpedToSec !== null ? clip.startSec : 0;
    void el.play().catch(() => {});
  };

  if (!resolved.streamUrl || mediaError) {
    return (
      <div className="mt-2.5 rounded-lg border border-rose-500/25 bg-rose-500/10 p-2.5 text-[11.5px] text-rose-200">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="font-medium">
              {resolved.originalIsMov
                ? '此片段为 ProRes 透明通道素材 (.mov)，浏览器无法直接解码播放'
                : '行内试播加载失败，浏览器暂不支持解码此媒体文件'}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {clip.audioPath && (
                <button
                  type="button"
                  onClick={() => onOpenFile(clip.audioPath!, `${clip.label || clip.clipId} (提纯人声)`)}
                  className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Sparkles className="h-3 w-3" />
                  试听提纯人声
                </button>
              )}
              {resolved.previewOpenPath && (
                <button
                  type="button"
                  onClick={() => onOpenFile(resolved.previewOpenPath, clip.label || clip.clipId)}
                  className="inline-flex items-center gap-1 rounded border border-white/[0.15] bg-white/[0.06] px-2 py-0.5 text-[10.5px] text-[#f5f0e6] hover:border-[#d4a853]/55"
                >
                  <Eye className="h-3 w-3 text-[#d4a853]" />
                  在文件预览中打开
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2.5 overflow-hidden rounded-lg border border-white/[0.09] bg-black">
      {/* Range / Fallback Info Bar */}
      {(jumpedToSec !== null || resolved.usedRawFallback || pausedAtEnd) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.07] bg-[#12151c] px-2.5 py-1 text-[10.5px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {jumpedToSec !== null && (
              <span className="inline-flex items-center gap-1 rounded bg-[#d4a853]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#f0cc82]">
                <Clock className="h-2.5 w-2.5" />
                起点 {formatTimecode(jumpedToSec)}
                {clip.endSec > clip.startSec ? ` → ${formatTimecode(clip.endSec)}` : ''}
              </span>
            )}
            {resolved.usedRawFallback && (
              <span className="rounded border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-300">
                MP4 源片试播
              </span>
            )}
            {pausedAtEnd && (
              <span className="text-[#9b958b]">已到达片段终点</span>
            )}
          </div>
          {jumpedToSec !== null && (
            <button
              type="button"
              onClick={handleReplaySegment}
              className="inline-flex items-center gap-1 rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[#ebe6dc] hover:border-[#d4a853]/50"
            >
              <RotateCcw className="h-2.5 w-2.5 text-[#d4a853]" />
              重播片段
            </button>
          )}
        </div>
      )}

      {resolved.renderAsAudio ? (
        <audio
          ref={(el) => {
            mediaRef.current = el;
          }}
          key={resolved.streamUrl}
          src={resolved.streamUrl}
          controls
          preload="metadata"
          onLoadedMetadata={(e) => seekAndPlayIfReady(e.currentTarget)}
          onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
          onError={() => setMediaError(true)}
          className="h-9 w-full"
        />
      ) : (
        <video
          ref={(el) => {
            mediaRef.current = el;
          }}
          key={resolved.streamUrl}
          src={resolved.streamUrl}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => seekAndPlayIfReady(e.currentTarget)}
          onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
          onError={() => setMediaError(true)}
          className="max-h-44 w-full bg-black"
        />
      )}
    </div>
  );
};

interface StackedSourceCardProps {
  source: MediaSourceGroup;
  searchQuery: string;
  onOpenFile: (path: string, name?: string) => void;
}

const StackedSourceCard: React.FC<StackedSourceCardProps> = ({
  source,
  searchQuery,
  onOpenFile,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [rawGroupOpen, setRawGroupOpen] = useState(false);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);

  const clipCount = source.clips.length;
  const isStacked = clipCount > 1;
  const platform = PLATFORM_META[source.platform] ?? PLATFORM_META.other;
  const isAudio = source.type === 'audio';

  const rawThumb = source.thumbnailUrl || source.thumbnailPath || '';
  const thumbUrl = rawThumb ? buildFileStreamUrl(rawThumb) : '';

  const { curatedClips, rawClips } = useMemo(() => {
    const curated: MediaClipItem[] = [];
    const raw: MediaClipItem[] = [];
    for (const c of source.clips) {
      if (CURATED_STATUSES.has(c.status)) {
        curated.push(c);
      } else {
        raw.push(c);
      }
    }
    curated.sort((a, b) => (CURATED_PRIORITY[a.status] ?? 9) - (CURATED_PRIORITY[b.status] ?? 9));
    return { curatedClips: curated, rawClips: raw };
  }, [source.clips]);

  const hasBothGroups = curatedClips.length > 0 && rawClips.length > 0;

  // Auto-open raw segments group if user is searching for a raw segment name
  const searchMatchesRaw = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return false;
    return rawClips.some(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.clipId.toLowerCase().includes(q) ||
        (c.quote && c.quote.toLowerCase().includes(q))
    );
  }, [searchQuery, rawClips]);

  const showRawGroup = !hasBothGroups || rawGroupOpen || searchMatchesRaw;

  const togglePlayClip = (clipId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPlayingClipId((prev) => (prev === clipId ? null : clipId));
  };

  const renderClipCard = (
    clip: MediaClipItem,
    idx: number,
    groupKind: 'curated' | 'raw'
  ) => {
    const statusMeta = CLIP_STATUS_META[clip.status] ?? CLIP_STATUS_META.downloaded;
    const isPlayingInline = playingClipId === clip.clipId;
    const resolved = resolvePlayableClipMedia(clip, source);
    const segDur = Math.max(0, clip.endSec - clip.startSec);

    // Determine whether this clip's timestamp is a relative sub-clip offset vs full source episode timestamp
    const isRelativeOffset =
      !isAudio &&
      groupKind === 'curated' &&
      hasBothGroups &&
      Boolean(clip.rawPath) &&
      clip.endSec < Math.max(source.durationSec * 0.5, 600);

    return (
      <div
        key={clip.clipId}
        className={`rounded-xl border p-2.5 transition-colors ${
          groupKind === 'curated'
            ? 'border-[#d4a853]/18 bg-[#161a22] hover:border-[#d4a853]/35'
            : 'border-white/[0.06] bg-[#14171f] hover:border-white/[0.14]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10.5px] font-semibold text-[#7d786f]">
                #{idx + 1}
              </span>
              <span
                title={
                  isRelativeOffset
                    ? '相对于所切源片分段的起止时间'
                    : groupKind === 'raw' && !isAudio
                      ? '源视频完整时间轴的起止时间'
                      : '片段起止时间'
                }
                className="inline-flex items-center gap-1 rounded bg-[#0d0f14] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#f0cc82]"
              >
                <Clock className="h-2.5 w-2.5" />
                {formatTimecode(clip.startSec)}–{formatTimecode(clip.endSec)}
              </span>
              {segDur > 0 && (
                <span className="font-mono text-[10px] text-[#7f7a71]">
                  ({segDur.toFixed(1)}s)
                </span>
              )}
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.className}`}
              >
                {statusMeta.label}
              </span>
              {isRelativeOffset && (
                <span className="rounded border border-[#d4a853]/25 bg-[#d4a853]/10 px-1.5 py-0.5 text-[9.5px] text-[#dfba6d]">
                  相对切点
                </span>
              )}
            </div>

            {clip.label && (
              <div className="mt-1.5 text-[12px] font-medium text-[#ebe6dc]">
                {clip.label}
              </div>
            )}

            {clip.quote && (
              <p className="mt-1 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-[#a8a296]">
                <Quote className="mt-0.5 h-3 w-3 shrink-0 text-[#d4a853]/70" />
                <span className="line-clamp-2 italic">“{clip.quote}”</span>
              </p>
            )}
          </div>
        </div>

        {/* Inline Playback Area */}
        {isPlayingInline && (
          <InlineClipPlayer clip={clip} resolved={resolved} onOpenFile={onOpenFile} />
        )}

        {/* Clip Action Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
          <button
            type="button"
            onClick={(e) => togglePlayClip(clip.clipId, e)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              isPlayingInline
                ? 'border-[#e04f3e]/60 bg-[#e04f3e]/20 text-[#ff9f94]'
                : 'border-white/[0.09] bg-white/[0.04] text-[#dfd8cc] hover:border-[#d4a853]/50 hover:text-white'
            }`}
          >
            {isPlayingInline ? (
              <>
                <Pause className="h-3 w-3" />
                收起试看
              </>
            ) : (
              <>
                <Play className="h-3 w-3" />
                行内试播
              </>
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {clip.audioPath && (
              <button
                type="button"
                onClick={() => onOpenFile(clip.audioPath!, `${clip.label || clip.clipId} (提纯人声)`)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 text-[10.5px] text-emerald-300 hover:bg-emerald-500/20"
              >
                <Sparkles className="h-3 w-3" />
                提纯人声
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenFile(resolved.previewOpenPath || clip.filePath, clip.label || clip.clipId)
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 py-1 text-[11px] text-[#ebe6dc] transition-colors hover:border-[#d4a853]/55 hover:bg-[#d4a853]/12"
            >
              <Eye className="h-3 w-3 text-[#d4a853]" />
              在文件预览中打开
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`relative transition-all ${!expanded && isStacked ? 'pb-3' : 'pb-0.5'}`}>
      {/* Physical Layered Stack Deck Visual (shows when collapsed & multiple clips from same source) */}
      {!expanded && isStacked && (
        <>
          {clipCount >= 3 && (
            <div className="pointer-events-none absolute right-5 bottom-0 left-5 h-5 rounded-b-2xl border border-white/[0.06] bg-[#12151c]" />
          )}
          <div className="pointer-events-none absolute right-2.5 bottom-1.5 left-2.5 h-5 rounded-b-2xl border border-white/[0.08] bg-[#151821]" />
        </>
      )}

      {/* Top Primary Source Card */}
      <div
        className={`stack-card-shadow relative z-10 overflow-hidden rounded-2xl border transition-all ${
          expanded
            ? 'border-[#d4a853]/45 bg-[#171b24]'
            : 'border-white/[0.09] bg-[#161920] hover:border-[#d4a853]/35'
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => setExpanded((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded((v) => !v);
            }
          }}
          className="flex cursor-pointer items-stretch gap-3 p-3 text-left transition-colors hover:bg-white/[0.02]"
        >
          {/* Thumbnail */}
          <div className="relative h-[68px] w-[104px] shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e1016]">
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={source.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${
                  isAudio
                    ? 'from-emerald-500/20 to-[#14171e]'
                    : 'from-[#e04f3e]/20 to-[#14171e]'
                }`}
              >
                {isAudio ? (
                  <Music2 className="h-5 w-5 text-[#66c2a3]" />
                ) : (
                  <Film className="h-5 w-5 text-[#e4bd6d]" />
                )}
              </div>
            )}

            {/* Duration Pill */}
            {source.durationSec > 0 && (
              <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[9.5px] text-[#f5f0e6]">
                {formatTimecode(source.durationSec)}
              </span>
            )}

            {/* Stack Layer Badge */}
            {isStacked && (
              <span className="absolute top-1 left-1 inline-flex items-center gap-0.5 rounded bg-[#e04f3e]/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-white shadow">
                <Layers className="h-2.5 w-2.5" />
                {curatedClips.length > 0 ? curatedClips.length : clipCount}
              </span>
            )}
          </div>

          {/* Info Column */}
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h4 className="line-clamp-2 text-[12.5px] leading-snug font-semibold text-[#f5f0e6]">
                  {source.title}
                </h4>
                <span className="mt-0.5 shrink-0 text-[#8d887e]">
                  {expanded ? (
                    <ChevronDown className="h-4 w-4 text-[#d4a853]" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </span>
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${platform.color}`}
                >
                  {platform.label}
                </span>

                <span className="inline-flex items-center gap-1 rounded-md border border-[#d4a853]/30 bg-[#d4a853]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#ebca7f]">
                  {hasBothGroups
                    ? `${curatedClips.length} 夹页 · ${rawClips.length} 原始段`
                    : clipCount > 0
                      ? `${clipCount} 片段`
                      : '整源未切片'}
                </span>

                {source.audioStats?.firstSoundSec !== undefined &&
                  source.audioStats.firstSoundSec > 0.2 && (
                    <span
                      title="已检测前导静音，合成时将自动避开"
                      className="rounded border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-emerald-300"
                    >
                      起音 {source.audioStats.firstSoundSec.toFixed(1)}s
                    </span>
                  )}

                {source.url && (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title={source.url}
                    className="rounded p-0.5 text-[#7f7a71] transition-colors hover:text-[#ebe6dc]"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {!expanded && clipCount > 0 && (
                <span className="text-[10.5px] text-[#8d887e]">点击展开片段</span>
              )}
            </div>
          </div>
        </div>

        {/* Expanded Individual Clips Drawer */}
        {expanded && (
          <div className="space-y-2.5 border-t border-white/[0.07] bg-[#11141b] p-2.5">
            {source.clips.length === 0 ? (
              <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#161920] px-3 py-2.5 text-[12px] text-[#9b958b]">
                <span>原始下载源文件</span>
                {source.localPath && (
                  <button
                    type="button"
                    onClick={() => onOpenFile(source.localPath!, source.title)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.05] px-2.5 py-1 text-[11px] text-[#f5f0e6] hover:border-[#d4a853]/50"
                  >
                    <Eye className="h-3 w-3 text-[#d4a853]" />
                    在文件预览中打开
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Group 1: Curated / Mounted / Purified Clips FIRST */}
                {curatedClips.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[10.5px] font-semibold tracking-wide text-[#e5be70]">
                        {isAudio ? '成片配乐选段' : '成片夹页'} ({curatedClips.length})
                      </span>
                      {!isAudio && hasBothGroups && (
                        <span className="text-[10px] text-[#847f75]">
                          时间戳为相对切点 · 点击试播自动定位
                        </span>
                      )}
                    </div>
                    {curatedClips.map((clip, idx) => renderClipCard(clip, idx, 'curated'))}
                  </div>
                )}

                {/* Group 2: Raw Downloaded Source Segments (collapsible when curated clips exist) */}
                {rawClips.length > 0 && (
                  <div className={hasBothGroups ? 'pt-1' : 'space-y-2'}>
                    {hasBothGroups ? (
                      <button
                        type="button"
                        onClick={() => setRawGroupOpen((v) => !v)}
                        className="flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-[#151820] px-2.5 py-1.5 text-left text-[11px] text-[#9c968b] transition-colors hover:border-white/[0.14] hover:text-[#ebe6dc]"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          {showRawGroup ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[#d4a853]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          原始下载分段 ({rawClips.length})
                        </span>
                        <span className="text-[10px] text-[#757068]">
                          源片时间轴 · {showRawGroup ? '收起' : '展开查看'}
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10.5px] font-semibold tracking-wide text-sky-300/90">
                          原始下载分段 ({rawClips.length})
                        </span>
                        {!isAudio && (
                          <span className="text-[10px] text-[#757068]">源片时间轴</span>
                        )}
                      </div>
                    )}

                    {showRawGroup && (
                      <div className={hasBothGroups ? 'mt-2 space-y-2' : 'space-y-2'}>
                        {rawClips.map((clip, idx) => renderClipCard(clip, idx, 'raw'))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const MediaLibraryPanel: React.FC<MediaLibraryPanelProps> = ({ sources, onOpenFile }) => {
  const [filterType, setFilterType] = useState<'all' | 'video' | 'audio'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sources.filter((s) => {
      if (filterType !== 'all' && s.type !== filterType) return false;
      if (!q) return true;
      const inTitle = s.title.toLowerCase().includes(q);
      const inClips = s.clips.some(
        (c) =>
          c.label.toLowerCase().includes(q) ||
          (c.quote && c.quote.toLowerCase().includes(q))
      );
      return inTitle || inClips;
    });
  }, [sources, filterType, search]);

  const totalClips = useMemo(
    () => sources.reduce((acc, s) => acc + s.clips.length, 0),
    [sources]
  );

  return (
    <div className="flex h-full flex-col">
      {/* Filter & Search Bar */}
      <div className="shrink-0 space-y-2.5 border-b border-white/[0.07] bg-[#14171e] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#0f1115] p-0.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                filterType === 'all'
                  ? 'bg-white/[0.1] text-[#f5f0e6]'
                  : 'text-[#8c877d] hover:text-[#ebe6dc]'
              }`}
            >
              全部 ({sources.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('video')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                filterType === 'video'
                  ? 'bg-[#e04f3e]/25 text-[#ff9f94]'
                  : 'text-[#8c877d] hover:text-[#ebe6dc]'
              }`}
            >
              <Video className="h-3 w-3" />
              视频源
            </button>
            <button
              type="button"
              onClick={() => setFilterType('audio')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                filterType === 'audio'
                  ? 'bg-[#4ea88a]/25 text-[#7ad3b5]'
                  : 'text-[#8c877d] hover:text-[#ebe6dc]'
              }`}
            >
              <Music2 className="h-3 w-3" />
              配乐/音频
            </button>
          </div>

          <span className="font-mono text-[10.5px] text-[#9b958b]">
            共 {totalClips} 个精选片段
          </span>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6f6a61]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索源视频标题、片段台词…"
            className="w-full rounded-xl border border-white/[0.08] bg-[#0f1115] py-1.5 pr-3 pl-8 text-[12px] text-[#ebe6dc] placeholder-[#615c54] outline-none focus:border-[#d4a853]/50"
          />
        </div>
      </div>

      {/* Stacked Media Cards List */}
      <div className="flex-1 overflow-y-auto p-4">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-[#78736a]">
              <Layers className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-[13.5px] font-medium text-[#e6e0d5]">
              {sources.length === 0 ? '素材库暂为空' : '没有匹配的素材'}
            </h3>
            <p className="mt-1.5 max-w-[260px] text-[12px] leading-relaxed text-[#7f7a71]">
              {sources.length === 0
                ? '通过 yt-dlp 检索下载的源视频与精选片段将自动按来源堆叠归组，点击卡片即可展开查看每条时间段与台词。'
                : '请尝试切换视频/音频筛选或清空搜索关键词。'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((source) => (
              <StackedSourceCard
                key={source.sourceId}
                source={source}
                searchQuery={search}
                onOpenFile={onOpenFile}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
