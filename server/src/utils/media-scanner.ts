import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  ClipStatus,
  FileKind,
  GeneratedVideo,
  MediaClipItem,
  MediaManifest,
  MediaSourceGroup,
  WorkspaceFileItem,
} from '../types/contract.js';
import { buildStreamUrl } from '../pipelines/registry.js';

const execFileAsync = promisify(execFile);

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);
const AUDIO_EXTS = new Set(['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg']);
const CODE_EXTS = new Set(['.py', '.js', '.ts', '.tsx', '.jsx', '.sh', '.css', '.html', '.yml', '.yaml']);
const BROWSER_PLAYABLE_MEDIA_EXTS = new Set([
  '.mp4',
  '.m4v',
  '.webm',
  '.wav',
  '.mp3',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
]);

function isBrowserPlayableMedia(filePath?: string): boolean {
  if (!filePath) return false;
  return BROWSER_PLAYABLE_MEDIA_EXTS.has(path.extname(filePath).toLowerCase());
}

function pickBrowserPlayableClipPath(candidates: Array<string | undefined>): string | undefined {
  // Prefer an existing browser-playable file on disk (never ProRes .mov or .mkv)
  for (const candidate of candidates) {
    if (candidate && isBrowserPlayableMedia(candidate) && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  // Fallback when manifest paths are referenced without local presence
  for (const candidate of candidates) {
    if (candidate && isBrowserPlayableMedia(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

const INTERNAL_STORE_FILES = new Set([
  'project.json',
  'messages.jsonl',
  'agent_transcript.json',
  'annotations.json',
]);

interface ProbeCacheEntry {
  key: string;
  durationSec?: number;
  width?: number;
  height?: number;
}

const probeCache = new Map<string, ProbeCacheEntry>();

export function inferFileKind(filePath: string): FileKind {
  const ext = path.extname(filePath).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (ext === '.md' || ext === '.markdown') return 'markdown';
  if (ext === '.json' || ext === '.jsonl') return 'json';
  if (CODE_EXTS.has(ext)) return 'code';
  if (ext === '.txt' || ext === '.log' || ext === '.srt' || ext === '.vtt' || ext === '.csv') return 'text';
  return 'other';
}

export function inferMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.mov':
      return 'video/quicktime';
    case '.webm':
      return 'video/webm';
    case '.mkv':
      return 'video/x-matroska';
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.m4a':
      return 'audio/mp4';
    case '.ogg':
      return 'audio/ogg';
    case '.flac':
      return 'audio/flac';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.svg':
      return 'image/svg+xml';
    case '.json':
    case '.jsonl':
      return 'application/json; charset=utf-8';
    case '.md':
      return 'text/markdown; charset=utf-8';
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
    case '.mjs':
    case '.ts':
    case '.py':
    case '.txt':
    case '.log':
    case '.srt':
    case '.vtt':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function inferCategory(relativePath: string): WorkspaceFileItem['category'] {
  const norm = relativePath.replace(/\\/g, '/').toLowerCase();
  if (norm.startsWith('output/') || (!norm.includes('/') && norm.endsWith('.mp4'))) {
    return 'output';
  }
  if (norm.includes('/qa/') || norm.startsWith('qa/') || norm.includes('contact_sheet') || norm.includes('audition_')) {
    return 'qa';
  }
  if (norm.includes('/assets') || norm.startsWith('assets/')) {
    return 'assets';
  }
  if (norm.startsWith('media/')) {
    return 'media';
  }
  if (norm.endsWith('.py') || norm.endsWith('.js') || norm.endsWith('.ts') || norm.endsWith('.sh') || norm.endsWith('.json')) {
    return 'scripts';
  }
  return 'other';
}

export function scanWorkspaceFiles(projectDir: string): WorkspaceFileItem[] {
  const results: WorkspaceFileItem[] = [];
  if (!fs.existsSync(projectDir)) return results;

  const walk = (dir: string, depth: number): void => {
    if (depth > 5 || results.length > 500) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__pycache__') {
        continue;
      }
      if (depth === 0 && (INTERNAL_STORE_FILES.has(entry.name) || entry.name === 'subagents')) {
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(fullPath);
          const relativePath = path.relative(projectDir, fullPath).replace(/\\/g, '/');
          results.push({
            path: fullPath,
            relativePath,
            name: entry.name,
            kind: inferFileKind(fullPath),
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
            category: inferCategory(relativePath),
          });
        } catch {
          // ignore disappearing file
        }
      }
    }
  };

  walk(projectDir, 0);

  // Sort: output first, then qa, then blueprint/json, then media, by updatedAt desc
  const categoryRank: Record<NonNullable<WorkspaceFileItem['category']>, number> = {
    output: 0,
    qa: 1,
    assets: 2,
    media: 3,
    scripts: 4,
    other: 5,
  };
  results.sort((a, b) => {
    const rankDiff = (categoryRank[a.category ?? 'other'] ?? 5) - (categoryRank[b.category ?? 'other'] ?? 5);
    if (rankDiff !== 0) return rankDiff;
    return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
  });

  return results;
}

const VALID_CLIP_STATUS = new Set<ClipStatus>([
  'downloaded',
  'purified',
  'stylized',
  'mounted',
  'discarded',
]);

function resolveMaybeRelative(projectDir: string, p?: string): string | undefined {
  if (!p || typeof p !== 'string') return undefined;
  return path.isAbsolute(p) ? p : path.resolve(projectDir, p);
}

export function readMediaManifest(projectDir: string): MediaSourceGroup[] {
  const manifestPath = path.join(projectDir, 'media_manifest.json');
  if (!fs.existsSync(manifestPath)) return [];

  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
      sources?: Array<Record<string, unknown>>;
    };
    const rawSources: Array<Record<string, unknown>> = Array.isArray(raw.sources) ? raw.sources : [];

    return rawSources.map((src, sIdx) => {
      const localPath = resolveMaybeRelative(projectDir, src.localPath as string | undefined);
      const thumbnailPath = resolveMaybeRelative(
        projectDir,
        (src.thumbnailPath as string | undefined) || (src.thumbnail as string | undefined)
      );
      const thumbnailUrl =
        typeof src.thumbnailUrl === 'string' && src.thumbnailUrl
          ? src.thumbnailUrl
          : thumbnailPath && fs.existsSync(thumbnailPath)
            ? buildStreamUrl(thumbnailPath)
            : undefined;

      const isAudioSource = src.type === 'audio';
      const rawClips = Array.isArray(src.clips) ? (src.clips as Array<Record<string, unknown>>) : [];
      const clips: MediaClipItem[] = rawClips.map((c, cIdx) => {
        const clipRawPath = resolveMaybeRelative(projectDir, c.rawPath as string | undefined);
        const clipFilePath =
          resolveMaybeRelative(projectDir, (c.filePath as string | undefined) || (c.rawPath as string | undefined)) ||
          localPath ||
          '';
        const explicitPreviewPath = resolveMaybeRelative(
          projectDir,
          (c.playablePath as string | undefined) || (c.previewPath as string | undefined)
        );
        const clipAudioPath = resolveMaybeRelative(projectDir, c.audioPath as string | undefined);
        const clipMountPath = resolveMaybeRelative(projectDir, c.mountPath as string | undefined);
        const clipThumbPath = resolveMaybeRelative(projectDir, c.thumbnailPath as string | undefined);
        const clipThumbUrl =
          typeof c.thumbnailUrl === 'string' && c.thumbnailUrl
            ? c.thumbnailUrl
            : clipThumbPath && fs.existsSync(clipThumbPath)
              ? buildStreamUrl(clipThumbPath)
              : undefined;
        const rawStatus = String(c.status ?? 'downloaded') as ClipStatus;

        // Preserve filePath (e.g. ProRes 4444 .mov), but resolve a Chrome-playable path for inline streaming
        const playablePath = pickBrowserPlayableClipPath([
          explicitPreviewPath,
          clipFilePath,
          clipRawPath,
          localPath,
          ...(isAudioSource ? [clipAudioPath] : []),
        ]);
        const streamUrl = playablePath ? buildStreamUrl(playablePath) : undefined;

        return {
          clipId: String(c.clipId || c.id || `clip_${sIdx}_${cIdx}`),
          label: String(c.label || c.title || c.clipId || `片段 ${cIdx + 1}`),
          startSec: Number(c.startSec ?? c.start ?? 0) || 0,
          endSec: Number(c.endSec ?? c.end ?? 0) || 0,
          quote: typeof c.quote === 'string' ? c.quote : undefined,
          status: VALID_CLIP_STATUS.has(rawStatus) ? rawStatus : 'downloaded',
          filePath: clipFilePath,
          rawPath: clipRawPath,
          playablePath,
          previewPath: playablePath,
          streamUrl,
          audioPath: clipAudioPath,
          mountPath: clipMountPath,
          thumbnailPath: clipThumbPath,
          thumbnailUrl: clipThumbUrl,
        };
      });

      const rawPlatform = String(src.platform ?? 'other').toLowerCase();
      const platform: MediaSourceGroup['platform'] =
        rawPlatform === 'youtube' || rawPlatform === 'bilibili' || rawPlatform === 'local'
          ? rawPlatform
          : 'other';

      return {
        sourceId: String(src.sourceId || src.id || `src_${sIdx}`),
        title: String(src.title || path.basename(localPath || `素材 ${sIdx + 1}`)),
        platform,
        url: typeof src.url === 'string' ? src.url : undefined,
        localPath,
        thumbnailPath,
        thumbnailUrl,
        durationSec: Number(src.durationSec ?? src.duration ?? 0) || 0,
        type: src.type === 'audio' ? 'audio' : 'video',
        downloadedAt: typeof src.downloadedAt === 'string' ? src.downloadedAt : undefined,
        audioStats:
          typeof src.audioStats === 'object' && src.audioStats
            ? (src.audioStats as MediaSourceGroup['audioStats'])
            : undefined,
        clips,
      };
    });
  } catch {
    return [];
  }
}

export async function probeMediaInfo(
  filePath: string
): Promise<{ durationSec?: number; width?: number; height?: number }> {
  try {
    const stat = fs.statSync(filePath);
    const cacheKey = `${stat.mtimeMs}:${stat.size}`;
    const cached = probeCache.get(filePath);
    if (cached && cached.key === cacheKey) {
      return {
        durationSec: cached.durationSec,
        width: cached.width,
        height: cached.height,
      };
    }

    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:format=duration',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 6000 }
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number }>;
      format?: { duration?: string };
    };
    const width = parsed.streams?.[0]?.width;
    const height = parsed.streams?.[0]?.height;
    const durationRaw = parsed.format?.duration ? Number(parsed.format.duration) : undefined;
    const durationSec =
      typeof durationRaw === 'number' && Number.isFinite(durationRaw)
        ? Math.round(durationRaw * 10) / 10
        : undefined;

    probeCache.set(filePath, { key: cacheKey, durationSec, width, height });
    return { durationSec, width, height };
  } catch {
    return {};
  }
}

function isIntermediateDeliverableName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith('base_scroll') ||
    lower.startsWith('tmp_') ||
    lower.startsWith('temp_') ||
    lower.includes('.tmp.')
  );
}

export async function scanGeneratedVideos(projectDir: string): Promise<GeneratedVideo[]> {
  const candidates: string[] = [];
  const seen = new Set<string>();
  if (!fs.existsSync(projectDir)) return [];

  // Strictly scan real deliverable MP4 outputs under <projectDir>/output/*.mp4
  // (NEVER include ProRes .mov, media/raw/*.mp4, or intermediate base_scroll videos)
  const outputDir = path.join(projectDir, 'output');
  if (fs.existsSync(outputDir)) {
    for (const name of fs.readdirSync(outputDir)) {
      if (name.startsWith('.') || isIntermediateDeliverableName(name)) continue;
      const full = path.join(outputDir, name);
      const ext = path.extname(name).toLowerCase();
      if (ext !== '.mp4') continue;
      try {
        if (!fs.statSync(full).isFile()) continue;
        const key = path.resolve(full);
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push(full);
      } catch {
        // ignore disappearing file
      }
    }
  }

  const videos: GeneratedVideo[] = [];
  for (const filePath of candidates) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    if (stat.size < 1024) continue;
    const name = path.basename(filePath);
    const lower = name.toLowerCase();
    const info = await probeMediaInfo(filePath);

    let aspectRatio: '16:9' | '9:16' = '16:9';
    if (
      lower.includes('9x16') ||
      lower.includes('9_16') ||
      lower.includes('vertical') ||
      name.includes('竖屏')
    ) {
      aspectRatio = '9:16';
    } else if (info.width && info.height && info.height > info.width) {
      aspectRatio = '9:16';
    }

    let variant: GeneratedVideo['variant'] = 'master';
    if (
      lower.includes('compressed') ||
      lower.includes('share') ||
      name.includes('压缩') ||
      name.includes('分享')
    ) {
      variant = 'compressed';
    } else if (lower.includes('draft') || lower.includes('preview') || name.includes('草稿')) {
      variant = 'draft';
    } else if (lower.includes('clip_')) {
      variant = 'clip';
    }

    const id = `vid_${crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 10)}`;
    videos.push({
      id,
      name,
      path: filePath,
      aspectRatio,
      variant,
      durationSec: info.durationSec,
      resolution: info.width && info.height ? `${info.width}x${info.height}` : undefined,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    });
  }

  // Deterministic deliverable order: 16:9 Master → 16:9 Compressed → 9:16 Master → 9:16 Compressed
  const deliverableRank = (v: GeneratedVideo): number => {
    const aspectBase = v.aspectRatio === '16:9' ? 0 : 2;
    if (v.variant === 'master') return aspectBase;
    if (v.variant === 'compressed') return aspectBase + 1;
    if (v.variant === 'draft') return 4 + (v.aspectRatio === '16:9' ? 0 : 1);
    return 6;
  };

  videos.sort((a, b) => {
    const rankDiff = deliverableRank(a) - deliverableRank(b);
    if (rankDiff !== 0) return rankDiff;
    const timeDiff = (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
    if (timeDiff !== 0) return timeDiff;
    return a.name.localeCompare(b.name);
  });

  return videos;
}

export const listGeneratedVideos = scanGeneratedVideos;
