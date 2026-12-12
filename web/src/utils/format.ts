import type {
  AnnotationTag,
  FileKind,
  GeneratedVideo,
  VideoAnnotation,
  WorkspaceFileItem,
} from '../types/api';

export function formatTimecode(sec: number, showTenths = false): string {
  if (!Number.isFinite(sec) || sec < 0) return showTenths ? '00:00.0' : '00:00';
  const roundedTenths = Math.round(sec * 10);
  const totalSec = showTenths ? Math.floor(roundedTenths / 10) : Math.floor(sec);
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  const base = `${String(mins).padStart(2, '0')}:${String(remSec).padStart(2, '0')}`;
  if (!showTenths) return base;
  const tenths = roundedTenths % 10;
  return `${base}.${tenths}`;
}

export function formatDurationHuman(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0s';
  if (sec < 60) return `${Math.round(sec)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}h ${remMin}m`;
}

export function formatCostCny(costCny?: number, costUsd?: number): string {
  const cny =
    typeof costCny === 'number' && Number.isFinite(costCny)
      ? costCny
      : typeof costUsd === 'number' && Number.isFinite(costUsd)
        ? costUsd * 7.2
        : 0;
  if (cny === 0) return '¥0.00';
  if (cny < 0.01) return '<¥0.01';
  return `¥${cny.toFixed(2)}`;
}

export function formatTokens(tokens?: number): string {
  if (!tokens || tokens <= 0) return '0';
  if (tokens < 1000) return String(tokens);
  if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(1)}K`;
  return `${(tokens / 1_000_000).toFixed(2)}M`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function inferFileKind(pathOrName: string): FileKind {
  const lower = pathOrName.toLowerCase();
  if (/\.(mp4|mov|webm|mkv|m4v)$/.test(lower)) return 'video';
  if (/\.(png|jpg|jpeg|webp|gif|svg)$/.test(lower)) return 'image';
  if (/\.(wav|mp3|m4a|aac|flac|ogg)$/.test(lower)) return 'audio';
  if (/\.(md|markdown)$/.test(lower)) return 'markdown';
  if (/\.json$/.test(lower)) return 'json';
  if (/\.(py|js|jsx|ts|tsx|css|html|sh|yaml|yml|toml)$/.test(lower)) return 'code';
  if (/\.(txt|log|srt|vtt|csv)$/.test(lower)) return 'text';
  return 'other';
}

export function basenameOf(pathStr: string): string {
  const parts = pathStr.split(/[\\/]/);
  return parts[parts.length - 1] || pathStr;
}

export function normalizePathForCompare(pathStr: string): string {
  return pathStr
    .replace(/\\/g, '/')
    .replace(/^\/private(?=\/(?:tmp|var)\/)/, '')
    .replace(/\/+$/, '');
}

export function isUnplayableMovPath(pathOrUrl?: string): boolean {
  if (!pathOrUrl) return false;
  const trimmed = pathOrUrl.trim();
  if (/\.mov(\?.*)?$/i.test(trimmed)) return true;
  try {
    const idx = trimmed.indexOf('path=');
    if (idx >= 0) {
      const rest = trimmed.slice(idx + 5).split('&')[0];
      const decoded = decodeURIComponent(rest);
      if (/\.mov$/i.test(decoded)) return true;
    }
  } catch {
    // ignore malformed URI
  }
  return false;
}

export function annotationMatchesVideo(ann: VideoAnnotation, videoPath: string): boolean {
  if (!ann.videoPath) return true;
  if (ann.videoPath === videoPath) return true;
  const normA = normalizePathForCompare(ann.videoPath);
  const normB = normalizePathForCompare(videoPath);
  if (normA === normB) return true;
  if (normB.endsWith(`/${normA}`) || normA.endsWith(`/${normB}`)) return true;
  return false;
}

function isMediaRawOrMov(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  return (
    norm.endsWith('.mov') ||
    norm.includes('/media/raw/') ||
    norm.startsWith('media/raw/') ||
    norm.includes('/styled_clips/')
  );
}

function inferDeliverableMeta(name: string): {
  aspectRatio: '16:9' | '9:16';
  variant: GeneratedVideo['variant'];
} {
  const lower = name.toLowerCase();
  const aspectRatio: '16:9' | '9:16' =
    lower.includes('9x16') || lower.includes('9_16') || name.includes('竖屏') || lower.includes('vertical')
      ? '9:16'
      : '16:9';
  const variant: GeneratedVideo['variant'] =
    lower.includes('compressed') || lower.includes('share') || name.includes('压缩') || name.includes('分享')
      ? 'compressed'
      : lower.includes('draft') || lower.includes('rough') || name.includes('草稿')
        ? 'draft'
        : 'master';
  return { aspectRatio, variant };
}

function deliverableSortRank(v: GeneratedVideo): number {
  const aspectRank = v.aspectRatio === '16:9' ? 0 : 10;
  const variantRank =
    v.variant === 'master' ? 0 : v.variant === 'compressed' ? 1 : v.variant === 'draft' ? 2 : 3;
  return aspectRank + variantRank;
}

export function getEditorVideoLists(
  projectVideos: GeneratedVideo[],
  projectFiles: WorkspaceFileItem[]
): {
  deliverables: GeneratedVideo[];
  baseScrolls: GeneratedVideo[];
} {
  const deliverableMap = new Map<string, GeneratedVideo>();

  for (const v of projectVideos) {
    if (!v.path || isMediaRawOrMov(v.path)) continue;
    const key = normalizePathForCompare(v.path);
    if (!deliverableMap.has(key)) {
      const inferred = inferDeliverableMeta(v.name || basenameOf(v.path));
      deliverableMap.set(key, {
        ...v,
        aspectRatio: v.aspectRatio || inferred.aspectRatio,
        variant: v.variant || inferred.variant,
      });
    }
  }

  const baseScrollMap = new Map<string, GeneratedVideo>();

  for (const f of projectFiles) {
    if (f.kind !== 'video') continue;
    const normRel = (f.relativePath || f.path).replace(/\\/g, '/').toLowerCase();
    if (isMediaRawOrMov(f.path) || isMediaRawOrMov(normRel)) continue;
    if (!normRel.endsWith('.mp4')) continue;

    const key = normalizePathForCompare(f.path);
    const isOutput = f.category === 'output' || /(^|\/)output\/[^/]+\.mp4$/i.test(normRel);
    const isBaseScroll = /base_scroll/i.test(f.name);

    if (isOutput && !isBaseScroll) {
      if (!deliverableMap.has(key)) {
        const inferred = inferDeliverableMeta(f.name);
        deliverableMap.set(key, {
          id: f.path,
          name: f.name,
          path: f.path,
          aspectRatio: inferred.aspectRatio,
          variant: inferred.variant,
          durationSec: f.durationSec,
          sizeBytes: f.sizeBytes,
          createdAt: f.updatedAt,
        });
      }
    } else if (isBaseScroll && !deliverableMap.has(key) && !baseScrollMap.has(key)) {
      const inferred = inferDeliverableMeta(f.name);
      baseScrollMap.set(key, {
        id: f.path,
        name: f.name,
        path: f.path,
        aspectRatio: inferred.aspectRatio,
        variant: 'draft',
        durationSec: f.durationSec,
        sizeBytes: f.sizeBytes,
        createdAt: f.updatedAt,
      });
    }
  }

  const deliverables = Array.from(deliverableMap.values()).sort((a, b) => {
    const rankDiff = deliverableSortRank(a) - deliverableSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });

  const baseScrolls = Array.from(baseScrollMap.values()).sort((a, b) => {
    const rankDiff = deliverableSortRank(a) - deliverableSortRank(b);
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name);
  });

  return { deliverables, baseScrolls };
}

export function pickDefaultEditorVideo(
  deliverables: GeneratedVideo[],
  annotations: VideoAnnotation[],
  fallbackVideos: GeneratedVideo[] = []
): GeneratedVideo | null {
  const pool = deliverables.length > 0 ? deliverables : fallbackVideos;
  if (pool.length === 0) return null;

  const scored = pool.map((video, index) => {
    const matched = annotations.filter((a) => annotationMatchesVideo(a, video.path));
    const openCount = matched.filter((a) => !a.resolved).length;
    const savedCount = matched.length;
    return { video, openCount, savedCount, index };
  });

  scored.sort((a, b) => {
    if (a.openCount !== b.openCount) return b.openCount - a.openCount;
    if (a.savedCount !== b.savedCount) return b.savedCount - a.savedCount;
    const rankDiff = deliverableSortRank(a.video) - deliverableSortRank(b.video);
    if (rankDiff !== 0) return rankDiff;
    return a.index - b.index;
  });

  return scored[0]?.video ?? null;
}

export const ANNOTATION_TAGS: AnnotationTag[] = [
  '画面/构图',
  '去水印',
  '字幕/题签',
  '配音/人声',
  '配乐/节奏',
  '3D场景',
];

export const TAG_COLORS: Record<AnnotationTag, { bg: string; text: string; border: string; marker: string }> = {
  '画面/构图': {
    bg: 'bg-[#d4a853]/15',
    text: 'text-[#ebca7f]',
    border: 'border-[#d4a853]/35',
    marker: '#d4a853',
  },
  '去水印': {
    bg: 'bg-[#e04f3e]/15',
    text: 'text-[#f28477]',
    border: 'border-[#e04f3e]/40',
    marker: '#e04f3e',
  },
  '字幕/题签': {
    bg: 'bg-sky-500/15',
    text: 'text-sky-300',
    border: 'border-sky-400/35',
    marker: '#38bdf8',
  },
  '配音/人声': {
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-400/35',
    marker: '#34d399',
  },
  '配乐/节奏': {
    bg: 'bg-violet-500/15',
    text: 'text-violet-300',
    border: 'border-violet-400/35',
    marker: '#a78bfa',
  },
  '3D场景': {
    bg: 'bg-amber-500/15',
    text: 'text-amber-300',
    border: 'border-amber-400/35',
    marker: '#f59e0b',
  },
};

export function compileAnnotationsPrompt(
  annotations: VideoAnnotation[],
  videoName?: string
): string {
  const header = `请根据以下视频审片批注进行**局部精准修改**（复用未改动片段与音频缓存，不要重跑全流程）：${videoName ? `\n- 视频：\`${videoName}\`` : ''}`;
  const lines = annotations.map((ann, idx) => {
    const timeLabel =
      ann.type === 'range' && typeof ann.endSec === 'number'
        ? `${formatTimecode(ann.startSec, true)}–${formatTimecode(ann.endSec, true)}`
        : formatTimecode(ann.startSec, true);
    return `${idx + 1}. \`[${timeLabel}]\`【${ann.tag}】${ann.note}`;
  });
  return `${header}\n${lines.join('\n')}\n\n修改完成后请导出新版本视频并做快速 QA 自检。`;
}
