import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  Edit3,
  Film,
  Flag,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { buildFileStreamUrl } from '../api/client';
import type { AnnotationTag, GeneratedVideo, VideoAnnotation } from '../types/api';
import {
  ANNOTATION_TAGS,
  TAG_COLORS,
  annotationMatchesVideo,
  basenameOf,
  compileAnnotationsPrompt,
  formatTimecode,
  pickDefaultEditorVideo,
} from '../utils/format';

interface VideoEditorPanelProps {
  videos: GeneratedVideo[];
  previewVideos?: GeneratedVideo[];
  selectedVideoPath: string | null;
  onSelectVideoPath: (path: string) => void;
  annotations: VideoAnnotation[];
  onCreateAnnotation: (input: {
    videoPath: string;
    videoName?: string;
    type: 'point' | 'range';
    startSec: number;
    endSec?: number;
    tag: AnnotationTag;
    note: string;
  }) => Promise<void>;
  onUpdateAnnotation: (
    annotationId: string,
    patch: Partial<Pick<VideoAnnotation, 'note' | 'tag' | 'resolved'>>
  ) => Promise<void>;
  onDeleteAnnotation: (annotationId: string) => Promise<void>;
  onSendAnnotationsToAgent: (
    annotations: VideoAnnotation[],
    compiledPrompt: string,
    autoSend: boolean
  ) => Promise<void>;
}

const VARIANT_LABELS: Record<GeneratedVideo['variant'], string> = {
  master: '母带',
  compressed: '分享版',
  draft: '3D底片',
  clip: '片段',
};

export const VideoEditorPanel: React.FC<VideoEditorPanelProps> = ({
  videos,
  previewVideos = [],
  selectedVideoPath,
  onSelectVideoPath,
  annotations,
  onCreateAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onSendAnnotationsToAgent,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const initialFrameSeekedRef = useRef<string | null>(null);
  const seenAnnIdsRef = useRef<Set<string>>(new Set());

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [videoError, setVideoError] = useState(false);

  // Draft annotation marker state
  const [markerMode, setMarkerMode] = useState<'point' | 'range'>('point');
  const [inPoint, setInPoint] = useState<number | null>(null);
  const [outPoint, setOutPoint] = useState<number | null>(null);
  const [selectedTag, setSelectedTag] = useState<AnnotationTag>('画面/构图');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  // Timeline dragging state
  const [draggingRange, setDraggingRange] = useState(false);
  const dragOriginSecRef = useRef<number | null>(null);

  // Selected annotations for sending to Agent
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');
  const [editingTag, setEditingTag] = useState<AnnotationTag>('画面/构图');
  const [togglingResolvedId, setTogglingResolvedId] = useState<string | null>(null);

  const allListedVideos = useMemo(
    () => [...videos, ...previewVideos],
    [videos, previewVideos]
  );

  const activeVideo = useMemo(() => {
    if (selectedVideoPath) {
      const found = allListedVideos.find((v) => v.path === selectedVideoPath);
      if (found) return found;
      const lower = selectedVideoPath.toLowerCase();
      return {
        id: selectedVideoPath,
        name: basenameOf(selectedVideoPath),
        path: selectedVideoPath,
        aspectRatio: (lower.includes('9x16') || selectedVideoPath.includes('竖屏')
          ? '9:16'
          : '16:9') as '16:9' | '9:16',
        variant: (lower.includes('compressed') || selectedVideoPath.includes('压缩')
          ? 'compressed'
          : lower.includes('base_scroll')
            ? 'draft'
            : 'master') as GeneratedVideo['variant'],
      };
    }
    return pickDefaultEditorVideo(videos, annotations, previewVideos);
  }, [allListedVideos, videos, previewVideos, selectedVideoPath, annotations]);

  const activeVideoPath = activeVideo?.path ?? null;

  // Annotations matching current video
  const videoAnnotations = useMemo(() => {
    if (!activeVideoPath) return annotations;
    return annotations.filter((a) => annotationMatchesVideo(a, activeVideoPath));
  }, [annotations, activeVideoPath]);

  const openVideoAnnotations = useMemo(
    () => videoAnnotations.filter((a) => !a.resolved),
    [videoAnnotations]
  );

  // Auto-select newly arriving open annotations without overriding user manual unchecks
  useEffect(() => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      const existingIds = new Set(videoAnnotations.map((a) => a.id));
      for (const id of Array.from(next)) {
        if (!existingIds.has(id)) next.delete(id);
      }
      for (const ann of videoAnnotations) {
        if (!seenAnnIdsRef.current.has(ann.id)) {
          seenAnnIdsRef.current.add(ann.id);
          if (!ann.resolved) {
            next.add(ann.id);
          }
        }
      }
      return next;
    });
  }, [videoAnnotations]);

  // Reset player state when video changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(activeVideo?.durationSec ?? 0);
    setInPoint(null);
    setOutPoint(null);
    setVideoError(false);
    initialFrameSeekedRef.current = null;
  }, [activeVideoPath, activeVideo?.durationSec]);

  const seekTo = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, duration > 0 ? Math.min(sec, duration) : sec);
      if (videoRef.current) {
        videoRef.current.currentTime = clamped;
      }
      setCurrentTime(clamped);
    },
    [duration]
  );

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || videoError) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [videoError]);

  const markPointNow = useCallback(() => {
    setMarkerMode('point');
    setInPoint(Number(currentTime.toFixed(1)));
    setOutPoint(null);
  }, [currentTime]);

  const setRangeInNow = useCallback(() => {
    const t = Number(currentTime.toFixed(1));
    setMarkerMode('range');
    setInPoint(t);
    if (outPoint !== null && outPoint < t) {
      setOutPoint(null);
    }
  }, [currentTime, outPoint]);

  const setRangeOutNow = useCallback(() => {
    const t = Number(currentTime.toFixed(1));
    setMarkerMode('range');
    if (inPoint === null) {
      setInPoint(Math.max(0, Number((t - 3).toFixed(1))));
      setOutPoint(t);
    } else if (t < inPoint) {
      setOutPoint(inPoint);
      setInPoint(t);
    } else {
      setOutPoint(t);
    }
  }, [currentTime, inPoint]);

  // Keyboard shortcuts: Space (play/pause), M (point), I (in), O (out) when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!activeVideoPath) return;

      if (e.code === 'Space' || e.key === ' ') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
          return;
        }
        e.preventDefault();
        togglePlay();
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        markPointNow();
      } else if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        setRangeInNow();
      } else if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        setRangeOutNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeVideoPath, togglePlay, markPointNow, setRangeInNow, setRangeOutNow]);

  const secFromClientX = useCallback(
    (clientX: number): number => {
      const el = timelineRef.current;
      if (!el || duration <= 0) return 0;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return Number((ratio * duration).toFixed(1));
    },
    [duration]
  );

  const handleTimelineMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const sec = secFromClientX(e.clientX);
    seekTo(sec);
    dragOriginSecRef.current = sec;
    setDraggingRange(true);
  };

  useEffect(() => {
    if (!draggingRange) return;
    const onMove = (e: MouseEvent) => {
      const origin = dragOriginSecRef.current;
      if (origin === null) return;
      const cur = secFromClientX(e.clientX);
      seekTo(cur);
      if (Math.abs(cur - origin) >= 0.4) {
        setMarkerMode('range');
        setInPoint(Math.min(origin, cur));
        setOutPoint(Math.max(origin, cur));
      }
    };
    const onUp = () => {
      setDraggingRange(false);
      dragOriginSecRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingRange, secFromClientX, seekTo]);

  const handleSaveAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVideoPath || !noteInput.trim()) return;

    const startSec = inPoint !== null ? inPoint : Number(currentTime.toFixed(1));
    const isRange = markerMode === 'range' && outPoint !== null && outPoint > startSec;

    setSaving(true);
    try {
      await onCreateAnnotation({
        videoPath: activeVideoPath,
        videoName: activeVideo?.name,
        type: isRange ? 'range' : 'point',
        startSec,
        endSec: isRange ? outPoint : undefined,
        tag: selectedTag,
        note: noteInput.trim(),
      });
      setNoteInput('');
      setInPoint(null);
      setOutPoint(null);
    } finally {
      setSaving(false);
    }
  };

  const selectedAnnotationsForSend = useMemo(
    () => videoAnnotations.filter((a) => checkedIds.has(a.id)),
    [videoAnnotations, checkedIds]
  );

  const targetAnnotationsForSend = useMemo(
    () =>
      selectedAnnotationsForSend.length > 0
        ? selectedAnnotationsForSend
        : openVideoAnnotations,
    [selectedAnnotationsForSend, openVideoAnnotations]
  );

  const handleTriggerSendToAgent = async (autoSend: boolean) => {
    if (targetAnnotationsForSend.length === 0) return;
    const prompt = compileAnnotationsPrompt(targetAnnotationsForSend, activeVideo?.name);
    await onSendAnnotationsToAgent(targetAnnotationsForSend, prompt, autoSend);
  };

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleResolved = async (ann: VideoAnnotation) => {
    const nextResolved = !ann.resolved;
    setTogglingResolvedId(ann.id);
    try {
      await onUpdateAnnotation(ann.id, { resolved: nextResolved });
      setCheckedIds((prev) => {
        const next = new Set(prev);
        if (nextResolved) next.delete(ann.id);
        else next.add(ann.id);
        return next;
      });
    } finally {
      setTogglingResolvedId(null);
    }
  };

  const startEdit = (ann: VideoAnnotation) => {
    setEditingId(ann.id);
    setEditingNote(ann.note);
    setEditingTag(ann.tag);
  };

  const saveEdit = async (annId: string) => {
    if (!editingNote.trim()) {
      setEditingId(null);
      return;
    }
    await onUpdateAnnotation(annId, { note: editingNote.trim(), tag: editingTag });
    setEditingId(null);
  };

  const formatVideoOptionLabel = (v: GeneratedVideo) => {
    const matched = annotations.filter((a) => annotationMatchesVideo(a, v.path));
    const openCount = matched.filter((a) => !a.resolved).length;
    const totalCount = matched.length;
    let suffix = '';
    if (openCount > 0 && openCount < totalCount) {
      suffix = ` (${openCount} 待处理 / ${totalCount} 批注)`;
    } else if (openCount > 0) {
      suffix = ` (${totalCount} 批注)`;
    } else if (totalCount > 0) {
      suffix = ` (${totalCount} 批注 · 已解决)`;
    }
    return `[${v.aspectRatio} · ${VARIANT_LABELS[v.variant] || v.variant}] ${v.name}${suffix}`;
  };

  const safeDur = duration > 0 ? duration : 1;
  const playheadPct = Math.min(100, Math.max(0, (currentTime / safeDur) * 100));

  if (!activeVideo) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-[#78736a]">
          <Film className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-[13.5px] font-medium text-[#e6e0d5]">暂无可审片的生成视频</h3>
        <p className="mt-1.5 max-w-[270px] text-[12px] leading-relaxed text-[#7f7a71]">
          成片或粗剪渲染完成后会自动出现在这里，你也可以在「文件预览」点击任意 MP4 视频一键送入审片批注。
        </p>
      </div>
    );
  }

  const isCustomSelectedVideo = !allListedVideos.some((v) => v.path === activeVideo.path);
  const allResolvedAndUnchecked =
    videoAnnotations.length > 0 && targetAnnotationsForSend.length === 0;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Video Selector Bar */}
      <div className="shrink-0 border-b border-white/[0.07] bg-[#14171e] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Film className="h-3.5 w-3.5 shrink-0 text-[#e04f3e]" />
            <select
              value={activeVideo.path}
              onChange={(e) => onSelectVideoPath(e.target.value)}
              className="w-full min-w-0 truncate rounded-lg border border-white/[0.09] bg-[#0f1115] px-2.5 py-1 text-[12px] font-medium text-[#f5f0e6] outline-none focus:border-[#d4a853]/55"
            >
              {videos.length > 0 && (
                <optgroup label={`成片输出 (${videos.length})`}>
                  {videos.map((v) => (
                    <option key={v.path} value={v.path}>
                      {formatVideoOptionLabel(v)}
                    </option>
                  ))}
                </optgroup>
              )}
              {previewVideos.length > 0 && (
                <optgroup label={`3D 底片预览 (${previewVideos.length})`}>
                  {previewVideos.map((v) => (
                    <option key={v.path} value={v.path}>
                      {formatVideoOptionLabel(v)}
                    </option>
                  ))}
                </optgroup>
              )}
              {isCustomSelectedVideo && (
                <optgroup label="当前预览视频">
                  <option value={activeVideo.path}>{formatVideoOptionLabel(activeVideo)}</option>
                </optgroup>
              )}
            </select>
          </div>
          <span className="shrink-0 rounded-md border border-[#d4a853]/30 bg-[#d4a853]/12 px-2 py-0.5 font-mono text-[10.5px] text-[#ebca7f]">
            {activeVideo.aspectRatio}
          </span>
        </div>
      </div>

      {/* Scrollable Editor Workspace */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
        {/* Video Viewport */}
        <div className="overflow-hidden rounded-xl border border-white/[0.09] bg-black">
          {videoError ? (
            <div className="flex h-[200px] flex-col items-center justify-center gap-2 bg-[#0c0e13] px-4 text-center text-[12px] text-rose-200">
              <AlertCircle className="h-5 w-5 text-rose-400" />
              <div>当前视频格式浏览器无法直接解码播放</div>
              <div className="font-mono text-[10.5px] text-[#8d887e]">{activeVideo.name}</div>
            </div>
          ) : (
            <video
              ref={videoRef}
              key={activeVideo.path}
              src={buildFileStreamUrl(activeVideo.path)}
              playsInline
              preload="metadata"
              onClick={togglePlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => setVideoError(true)}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setDuration(el.duration);
                  // Softly jump past fade-in black frame at 00:00.0 so a vivid frame displays immediately
                  if (
                    initialFrameSeekedRef.current !== activeVideo.path &&
                    el.paused &&
                    el.currentTime === 0 &&
                    el.duration > 2
                  ) {
                    initialFrameSeekedRef.current = activeVideo.path;
                    el.currentTime = 1.5;
                    setCurrentTime(1.5);
                  }
                }
              }}
              className="mx-auto max-h-[240px] w-full cursor-pointer object-contain"
            />
          )}

          {/* Transport Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] bg-[#13161c] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => seekTo(currentTime - 1)}
                title="后退 1 秒"
                className="rounded p-1.5 text-[#a9a398] hover:bg-white/[0.06] hover:text-white"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                title="播放/暂停 (Space)"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#e04f3e] text-white hover:bg-[#ea6151]"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => seekTo(currentTime + 1)}
                title="前进 1 秒"
                className="rounded p-1.5 text-[#a9a398] hover:bg-white/[0.06] hover:text-white"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="font-mono text-[11.5px] text-[#f5f0e6]">
              <span>{formatTimecode(currentTime, true)}</span>
              <span className="mx-1 text-[#68635b]">/</span>
              <span className="text-[#8f897f]">{formatTimecode(duration, true)}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 0.5 : 1;
                setPlaybackRate(next);
                if (videoRef.current) videoRef.current.playbackRate = next;
              }}
              title="切换倍速"
              className="rounded border border-white/[0.09] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#cfc9bd] hover:text-white"
            >
              {playbackRate}x
            </button>
          </div>
        </div>

        {/* Custom Interactive Timeline Scrubber + Markers */}
        <div className="rounded-xl border border-white/[0.08] bg-[#14171e] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-medium text-[#b7b1a6]">
              时间轴打点（点击跳转 · 拖拽框选 · Space 播放）
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={markPointNow}
                title="快捷键 M：在当前时间打单点标记"
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  markerMode === 'point' && inPoint !== null
                    ? 'border-[#e04f3e]/65 bg-[#e04f3e]/20 text-[#ff9f94]'
                    : 'border-white/[0.1] bg-[#0f1115] text-[#cfc9bd] hover:border-[#d4a853]/50'
                }`}
              >
                <Flag className="h-3 w-3" />
                标记当前点 (M)
              </button>
              <button
                type="button"
                onClick={setRangeInNow}
                title="快捷键 I：设为时间段起点"
                className="rounded-md border border-white/[0.1] bg-[#0f1115] px-2 py-0.5 text-[10.5px] font-medium text-[#cfc9bd] hover:border-[#d4a853]/50 hover:text-white"
              >
                起点 (I)
              </button>
              <button
                type="button"
                onClick={setRangeOutNow}
                title="快捷键 O：设为时间段终点"
                className="rounded-md border border-white/[0.1] bg-[#0f1115] px-2 py-0.5 text-[10.5px] font-medium text-[#cfc9bd] hover:border-[#d4a853]/50 hover:text-white"
              >
                终点 (O)
              </button>
            </div>
          </div>

          {/* Interactive Track */}
          <div
            ref={timelineRef}
            onMouseDown={handleTimelineMouseDown}
            className="relative h-10 cursor-crosshair select-none rounded-lg border border-white/[0.08] bg-[#0c0e13]"
          >
            {/* Subtle tick marks */}
            <div className="pointer-events-none absolute inset-0 flex justify-between px-2 opacity-20">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => (
                <span key={t} className="h-2 w-px bg-white" />
              ))}
            </div>

            {/* Played Progress */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-l-lg bg-white/[0.06]"
              style={{ width: `${playheadPct}%` }}
            />

            {/* Saved Annotation Markers on Timeline */}
            {duration > 0 &&
              videoAnnotations.map((ann) => {
                const startPct = Math.min(100, Math.max(0, (ann.startSec / safeDur) * 100));
                const endPct =
                  ann.type === 'range' && typeof ann.endSec === 'number'
                    ? Math.min(100, Math.max(startPct + 1, (ann.endSec / safeDur) * 100))
                    : startPct;
                const color = ann.resolved
                  ? '#34d399'
                  : (TAG_COLORS[ann.tag]?.marker ?? '#d4a853');

                if (ann.type === 'range' && typeof ann.endSec === 'number') {
                  return (
                    <button
                      key={ann.id}
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => seekTo(ann.startSec)}
                      title={`[${formatTimecode(ann.startSec)}–${formatTimecode(ann.endSec)}] ${ann.tag}${ann.resolved ? ' (已解决)' : ''}: ${ann.note}`}
                      style={{
                        left: `${startPct}%`,
                        width: `${Math.max(1.5, endPct - startPct)}%`,
                        backgroundColor: `${color}35`,
                        borderColor: color,
                      }}
                      className={`absolute top-1.5 bottom-1.5 rounded border-x-2 transition-opacity hover:opacity-100 ${
                        ann.resolved ? 'opacity-55' : 'opacity-90'
                      }`}
                    />
                  );
                }

                return (
                  <button
                    key={ann.id}
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => seekTo(ann.startSec)}
                    title={`[@ ${formatTimecode(ann.startSec)}] ${ann.tag}${ann.resolved ? ' (已解决)' : ''}: ${ann.note}`}
                    style={{ left: `${startPct}%`, backgroundColor: color }}
                    className={`absolute top-1.5 bottom-1.5 w-1 -translate-x-1/2 rounded-full shadow ${
                      ann.resolved ? 'opacity-60' : ''
                    }`}
                  />
                );
              })}

            {/* Draft Selection Highlight */}
            {duration > 0 && inPoint !== null && (
              markerMode === 'range' && outPoint !== null && outPoint > inPoint ? (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 border-x-2 border-[#f0cc82] bg-[#d4a853]/30"
                  style={{
                    left: `${(inPoint / safeDur) * 100}%`,
                    width: `${((outPoint - inPoint) / safeDur) * 100}%`,
                  }}
                />
              ) : (
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#e04f3e] shadow-[0_0_8px_#e04f3e]"
                  style={{ left: `${(inPoint / safeDur) * 100}%` }}
                />
              )
            )}

            {/* Playhead Needle */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#faf6ee]"
              style={{ left: `${playheadPct}%` }}
            >
              <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 rounded-[2px] bg-[#faf6ee]" />
            </div>
          </div>

          {/* Active Draft Indicator */}
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1.5 font-mono text-[#ebca7f]">
              <BookmarkPlus className="h-3.5 w-3.5" />
              {markerMode === 'range' && inPoint !== null && outPoint !== null ? (
                <span>
                  时间段：{formatTimecode(inPoint, true)} – {formatTimecode(outPoint, true)} (
                  {(outPoint - inPoint).toFixed(1)}s)
                </span>
              ) : (
                <span>
                  时间点：@ {formatTimecode(inPoint ?? currentTime, true)}
                </span>
              )}
            </div>
            {(inPoint !== null || outPoint !== null) && (
              <button
                type="button"
                onClick={() => {
                  setInPoint(null);
                  setOutPoint(null);
                  setMarkerMode('point');
                }}
                className="text-[10.5px] text-[#8d887e] hover:text-[#ebe6dc]"
              >
                清除选区
              </button>
            )}
          </div>
        </div>

        {/* Add Annotation Form */}
        <form
          onSubmit={(e) => void handleSaveAnnotation(e)}
          className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#161920] p-3"
        >
          <div className="flex flex-wrap gap-1.5">
            {ANNOTATION_TAGS.map((tag) => {
              const active = selectedTag === tag;
              const style = TAG_COLORS[tag];
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(tag)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all ${
                    active
                      ? `${style.bg} ${style.text} ${style.border}`
                      : 'border-white/[0.08] bg-[#11141a] text-[#9b958b] hover:text-[#ebe6dc]'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="输入批注说明，例如：此处右上角有台标残留，裁剪范围向右移 36px…"
              className="min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-[#0f1115] px-3 py-2 text-[12px] text-[#f5f0e6] placeholder-[#615c54] outline-none focus:border-[#d4a853]/55"
            />
            <button
              type="submit"
              disabled={saving || !noteInput.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#d4a853] px-3 py-2 text-[12px] font-semibold text-[#14171e] transition-all hover:bg-[#e3b963] disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              保存批注
            </button>
          </div>
        </form>

        {/* Saved Annotations List */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11.5px] font-medium text-[#b5afa3]">
              已保存批注 ({videoAnnotations.length})
              {videoAnnotations.length > 0 && openVideoAnnotations.length < videoAnnotations.length && (
                <span className="ml-1.5 font-normal text-[#7f7a71]">
                  · {openVideoAnnotations.length} 待处理 /{' '}
                  {videoAnnotations.length - openVideoAnnotations.length} 已解决
                </span>
              )}
            </span>
            {videoAnnotations.length > 0 && (
              <span className="text-[10.5px] text-[#7f7a71]">
                {selectedAnnotationsForSend.length > 0
                  ? `已勾选 ${selectedAnnotationsForSend.length} 条用于发给 Agent`
                  : openVideoAnnotations.length > 0
                    ? `将发送 ${openVideoAnnotations.length} 条待处理批注`
                    : '暂无待发送批注'}
              </span>
            )}
          </div>

          {videoAnnotations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.08] p-4 text-center text-[11.5px] text-[#7c776e]">
              播放视频并按 <kbd className="rounded bg-white/[0.08] px-1 font-mono text-[#ebe6dc]">M</kbd> 打点或按{' '}
              <kbd className="rounded bg-white/[0.08] px-1 font-mono text-[#ebe6dc]">I</kbd>/
              <kbd className="rounded bg-white/[0.08] px-1 font-mono text-[#ebe6dc]">O</kbd> 选段添加审片修改意见
            </div>
          ) : (
            <div className="space-y-2">
              {videoAnnotations.map((ann) => {
                const tagStyle = TAG_COLORS[ann.tag] ?? TAG_COLORS['画面/构图'];
                const checked = checkedIds.has(ann.id);
                const isEditing = editingId === ann.id;
                const timeText =
                  ann.type === 'range' && typeof ann.endSec === 'number'
                    ? `${formatTimecode(ann.startSec, true)}–${formatTimecode(ann.endSec, true)}`
                    : `@ ${formatTimecode(ann.startSec, true)}`;

                return (
                  <div
                    key={ann.id}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      ann.resolved
                        ? 'border-emerald-500/20 bg-[#13181a]/80 opacity-85 hover:opacity-100'
                        : 'border-white/[0.08] bg-[#161920] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => toggleChecked(ann.id)}
                        title={
                          checked
                            ? '取消勾选'
                            : ann.resolved
                              ? '勾选此已解决批注以重新发给 Agent'
                              : '勾选此批注发给 Agent'
                        }
                        className="mt-0.5 shrink-0 text-[#d4a853]"
                      >
                        {checked ? (
                          <CheckSquare className="h-4 w-4" />
                        ) : (
                          <Square className="h-4 w-4 text-[#6d685f]" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => seekTo(ann.startSec)}
                              title="跳转到此时间点"
                              className="rounded bg-[#0d0f14] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#f0cc82] hover:bg-[#d4a853]/20"
                            >
                              {timeText}
                            </button>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${tagStyle.bg} ${tagStyle.text} ${tagStyle.border}`}
                            >
                              {ann.tag}
                            </span>
                            {ann.resolved && (
                              <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                                <CheckCircle2 className="h-2.5 w-2.5" />
                                已解决
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={togglingResolvedId === ann.id}
                              onClick={() => void handleToggleResolved(ann)}
                              title={ann.resolved ? '重新打开此批注' : '标记为已解决'}
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                                ann.resolved
                                  ? 'border border-white/[0.1] bg-white/[0.04] text-[#cfc9bd] hover:border-[#d4a853]/50 hover:text-white'
                                  : 'border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                              }`}
                            >
                              {ann.resolved ? (
                                <>
                                  <RotateCcw className="h-2.5 w-2.5" />
                                  重新打开
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  标记已解决
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(ann)}
                              title="编辑批注"
                              className="rounded p-1 text-[#8d887e] hover:bg-white/[0.06] hover:text-white"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteAnnotation(ann.id)}
                              title="删除批注"
                              className="rounded p-1 text-[#8d887e] hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <div className="mt-2 space-y-1.5">
                            <div className="flex flex-wrap gap-1">
                              {ANNOTATION_TAGS.map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => setEditingTag(t)}
                                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                                    editingTag === t
                                      ? 'bg-[#d4a853] font-medium text-[#14171e]'
                                      : 'bg-white/[0.05] text-[#a9a398]'
                                  }`}
                                >
                                  {t}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              <input
                                value={editingNote}
                                onChange={(e) => setEditingNote(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void saveEdit(ann.id);
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                className="flex-1 rounded-lg border border-[#d4a853]/50 bg-[#0f1115] px-2 py-1 text-[12px] text-[#f5f0e6] outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void saveEdit(ann.id)}
                                className="rounded p-1 text-[#4ea88a] hover:bg-white/[0.06]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded p-1 text-[#8d887e] hover:bg-white/[0.06]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p
                            onClick={() => seekTo(ann.startSec)}
                            className={`mt-1.5 cursor-pointer text-[12px] leading-relaxed ${
                              ann.resolved ? 'text-[#b5afa3]' : 'text-[#e5dfd4]'
                            }`}
                          >
                            {ann.note}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Bottom CTA: Send Annotations to Agent */}
      <div className="shrink-0 border-t border-white/[0.07] bg-[#14171e] px-3.5 py-3">
        {allResolvedAndUnchecked && (
          <div className="mb-2 rounded-lg border border-emerald-500/20 bg-emerald-500/8 px-2.5 py-1.5 text-center text-[11px] text-emerald-200/90">
            当前批注均已解决，可勾选重新发送或新增批注
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={targetAnnotationsForSend.length === 0}
            onClick={() => void handleTriggerSendToAgent(false)}
            className="rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-[12px] font-medium text-[#dfd8cc] transition-colors hover:border-[#d4a853]/45 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            填入输入框
          </button>
          <button
            type="button"
            disabled={targetAnnotationsForSend.length === 0}
            onClick={() => void handleTriggerSendToAgent(true)}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] px-4 py-2 text-[12.5px] font-medium text-white shadow-[0_8px_20px_-8px_rgba(224,79,62,0.9)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            一键发给 Agent 修改 ({targetAnnotationsForSend.length})
          </button>
        </div>
      </div>
    </div>
  );
};
