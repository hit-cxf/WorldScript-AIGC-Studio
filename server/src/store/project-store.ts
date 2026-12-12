import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AgentMessage } from '@earendil-works/pi-agent-core';
import type {
  AnnotationTag,
  AspectRatioOption,
  ChatMessage,
  FileChipRef,
  ProjectDetail,
  ProjectStats,
  ProjectStatus,
  ProjectSummary,
  SubagentRecord,
  SubagentStep,
  ToolCallRecord,
  VideoAnnotation,
} from '../types/contract.js';
import { ALLOWED_ANNOTATION_TAGS } from '../types/contract.js';
import { ensureDir, getProjectsDir } from '../config/paths.js';
import { listPipelines } from '../pipelines/registry.js';
import {
  readMediaManifest,
  scanGeneratedVideos,
  scanWorkspaceFiles,
} from '../utils/media-scanner.js';

interface StoredProjectMeta extends ProjectSummary {
  workspaceDir: string;
  stats: ProjectStats;
}

export function generateId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}_${ts}_${rand}`;
}

function emptyStats(): ProjectStats {
  return {
    totalCostUsd: 0,
    totalCostCny: 0,
    totalTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    reasoningTokens: 0,
    elapsedSec: 0,
    turnCount: 0,
  };
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export function getProjectDir(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || safeId !== projectId) {
    throw new Error(`非法项目 ID: ${projectId}`);
  }
  return path.join(getProjectsDir(), safeId);
}

export function projectExists(projectId: string): boolean {
  try {
    const dir = getProjectDir(projectId);
    return fs.existsSync(path.join(dir, 'project.json'));
  } catch {
    return false;
  }
}

export function readProjectMeta(projectId: string): StoredProjectMeta | null {
  try {
    const dir = getProjectDir(projectId);
    const metaPath = path.join(dir, 'project.json');
    if (!fs.existsSync(metaPath)) return null;
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as StoredProjectMeta;
    return {
      ...raw,
      workspaceDir: dir,
      stats: { ...emptyStats(), ...(raw.stats ?? {}) },
    };
  } catch {
    return null;
  }
}

export function writeProjectMeta(meta: StoredProjectMeta): void {
  const dir = getProjectDir(meta.id);
  writeJsonAtomic(path.join(dir, 'project.json'), meta);
}

export function listProjects(): ProjectSummary[] {
  const root = getProjectsDir();
  ensureDir(root);
  const items: ProjectSummary[] = [];

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const meta = readProjectMeta(entry.name);
    if (!meta) continue;
    items.push({
      id: meta.id,
      title: meta.title,
      pipelineId: meta.pipelineId,
      pipelineName: meta.pipelineName,
      aspectRatio: meta.aspectRatio,
      stylePreset: meta.stylePreset,
      status: meta.status,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
      stats: meta.stats,
    });
  }

  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return items;
}

export async function createProject(input: {
  title: string;
  pipelineId?: string;
  aspectRatio?: AspectRatioOption;
  stylePreset?: string;
}): Promise<ProjectDetail> {
  const pipelineId = input.pipelineId?.trim() || 'papercraft-remix';
  const pipelines = listPipelines();
  const matched = pipelines.find((p) => p.id === pipelineId);
  const pipelineName = matched?.name || pipelineId;

  const id = generateId('proj');
  const dir = getProjectDir(id);
  ensureDir(dir);
  ensureDir(path.join(dir, 'media'));
  ensureDir(path.join(dir, 'output'));
  ensureDir(path.join(dir, 'subagents'));

  const now = new Date().toISOString();
  const meta: StoredProjectMeta = {
    id,
    title: input.title?.trim() || '未命名立体书项目',
    pipelineId,
    pipelineName,
    aspectRatio: input.aspectRatio || '16:9',
    stylePreset: input.stylePreset,
    status: 'idle',
    workspaceDir: dir,
    createdAt: now,
    updatedAt: now,
    stats: emptyStats(),
  };

  writeProjectMeta(meta);
  writeJsonAtomic(path.join(dir, 'annotations.json'), []);
  writeJsonAtomic(path.join(dir, 'agent_transcript.json'), []);

  return (await getProjectDetail(id))!;
}

export function updateProjectMeta(
  projectId: string,
  patch: Partial<{
    title: string;
    aspectRatio: AspectRatioOption;
    stylePreset: string;
    status: ProjectStatus;
    stats: ProjectStats;
  }>
): ProjectSummary | null {
  const meta = readProjectMeta(projectId);
  if (!meta) return null;

  const updated: StoredProjectMeta = {
    ...meta,
    title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim() : meta.title,
    aspectRatio: patch.aspectRatio ?? meta.aspectRatio,
    stylePreset: patch.stylePreset ?? meta.stylePreset,
    status: patch.status ?? meta.status,
    stats: patch.stats ?? meta.stats,
    updatedAt: new Date().toISOString(),
  };
  writeProjectMeta(updated);

  return {
    id: updated.id,
    title: updated.title,
    pipelineId: updated.pipelineId,
    pipelineName: updated.pipelineName,
    aspectRatio: updated.aspectRatio,
    stylePreset: updated.stylePreset,
    status: updated.status,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
    stats: updated.stats,
  };
}

export function deleteProject(projectId: string): boolean {
  if (!projectExists(projectId)) return false;
  const dir = getProjectDir(projectId);
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

// ── Chat Messages (messages.jsonl) ───────────────────────────────────────────

export function readChatMessages(projectId: string): ChatMessage[] {
  const dir = getProjectDir(projectId);
  const file = path.join(dir, 'messages.jsonl');
  if (!fs.existsSync(file)) return [];

  const lines = fs.readFileSync(file, 'utf-8').split('\n').filter((l) => l.trim());
  const byId = new Map<string, ChatMessage>();
  const order: string[] = [];

  for (const line of lines) {
    try {
      const msg = JSON.parse(line) as ChatMessage;
      if (!byId.has(msg.id)) order.push(msg.id);
      byId.set(msg.id, { ...msg, isStreaming: false });
    } catch {
      // skip malformed line
    }
  }
  return order.map((id) => byId.get(id)!);
}

export function appendOrUpdateChatMessage(projectId: string, msg: ChatMessage): void {
  const dir = getProjectDir(projectId);
  const file = path.join(dir, 'messages.jsonl');
  ensureDir(dir);
  fs.appendFileSync(file, `${JSON.stringify({ ...msg, isStreaming: false })}\n`, 'utf-8');
}

// ── Resumable Pi Agent Transcript (agent_transcript.json) ────────────────────

export function readAgentTranscript(projectId: string): AgentMessage[] {
  const dir = getProjectDir(projectId);
  const file = path.join(dir, 'agent_transcript.json');
  if (!fs.existsSync(file)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return Array.isArray(parsed) ? (parsed as AgentMessage[]) : [];
  } catch {
    return [];
  }
}

export function writeAgentTranscript(projectId: string, messages: AgentMessage[]): void {
  const dir = getProjectDir(projectId);
  // Strip huge inline base64 images before writing transcript to disk to keep JSON lean & fast
  const sanitized = messages.map((m) => {
    if (m.role === 'toolResult' && Array.isArray(m.content)) {
      return {
        ...m,
        content: m.content.map((block) =>
          block.type === 'image'
            ? { type: 'text' as const, text: `[Persisted inspected image (${block.mimeType}) omitted from disk transcript]` }
            : block
        ),
      };
    }
    return m;
  });
  writeJsonAtomic(path.join(dir, 'agent_transcript.json'), sanitized);
}

// ── Subagents (subagents/<id>.json) ──────────────────────────────────────────

function dedupeFileRefs(...groups: Array<FileChipRef[] | undefined>): FileChipRef[] | undefined {
  const byPath = new Map<string, FileChipRef>();
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const ref of group) {
      if (ref?.path) {
        byPath.set(ref.path, ref);
      }
    }
  }
  return byPath.size > 0 ? Array.from(byPath.values()) : undefined;
}

/**
 * Coalesces legacy persisted subagent transcripts that emitted separate
 * tool_execution_start + tool_execution_end step entries (including non-consecutive
 * parallel tool calls) into one step per toolCallId without mutating files on disk.
 */
export function coalesceSubagentSteps(steps: SubagentStep[]): SubagentStep[] {
  if (!Array.isArray(steps)) return [];

  const merged: SubagentStep[] = [];
  const byToolCallId = new Map<string, number>();

  for (const step of steps) {
    const tcId = step.toolCallId || step.toolCall?.id;
    if (tcId && step.toolCall && (step.type === 'tool' || step.type === 'error')) {
      const existingIdx = byToolCallId.get(tcId);
      if (existingIdx !== undefined) {
        const existing = merged[existingIdx];
        const prevTc = existing.toolCall;
        const nextTc = step.toolCall;
        const mergedStatus: ToolCallRecord['status'] =
          nextTc.status === 'error' || prevTc?.status === 'error' || step.type === 'error'
            ? 'error'
            : nextTc.status === 'done' || prevTc?.status === 'done'
              ? 'done'
              : 'running';

        const mergedRefs = dedupeFileRefs(
          existing.fileRefs,
          prevTc?.fileRefs,
          step.fileRefs,
          nextTc.fileRefs
        );

        const mergedToolCall: ToolCallRecord = {
          ...(prevTc ?? nextTc),
          ...nextTc,
          id: tcId,
          name: nextTc.name || prevTc?.name || 'tool',
          status: mergedStatus,
          params: nextTc.params ?? prevTc?.params,
          outputSummary: nextTc.outputSummary ?? prevTc?.outputSummary,
          durationMs:
            typeof nextTc.durationMs === 'number' ? nextTc.durationMs : prevTc?.durationMs,
          startedAt: prevTc?.startedAt ?? nextTc.startedAt,
          endedAt: nextTc.endedAt ?? prevTc?.endedAt,
          fileRefs: mergedRefs,
        };

        merged[existingIdx] = {
          ...existing,
          type: mergedStatus === 'error' ? 'error' : 'tool',
          toolCallId: tcId,
          content: mergedToolCall.outputSummary || step.content || existing.content,
          toolCall: mergedToolCall,
          fileRefs: mergedRefs,
          timestamp: nextTc.endedAt || step.timestamp || existing.timestamp,
        };
      } else {
        byToolCallId.set(tcId, merged.length);
        const refs = dedupeFileRefs(step.fileRefs, step.toolCall.fileRefs);
        merged.push({
          ...step,
          toolCallId: tcId,
          fileRefs: refs,
          toolCall: {
            ...step.toolCall,
            id: tcId,
            fileRefs: refs,
          },
        });
      }
      continue;
    }

    merged.push(step);
  }

  return merged;
}

function normalizeSubagentRecord(rec: SubagentRecord): SubagentRecord {
  return {
    ...rec,
    steps: coalesceSubagentSteps(rec.steps),
  };
}

export function readSubagents(projectId: string): SubagentRecord[] {
  const dir = path.join(getProjectDir(projectId), 'subagents');
  if (!fs.existsSync(dir)) return [];

  const records: SubagentRecord[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf-8')) as SubagentRecord;
      records.push(normalizeSubagentRecord(rec));
    } catch {
      // ignore corrupted file
    }
  }
  records.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return records;
}

export function readSubagent(projectId: string, subagentId: string): SubagentRecord | null {
  const safeSubId = subagentId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeSubId) return null;
  const file = path.join(getProjectDir(projectId), 'subagents', `${safeSubId}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    const rec = JSON.parse(fs.readFileSync(file, 'utf-8')) as SubagentRecord;
    return normalizeSubagentRecord(rec);
  } catch {
    return null;
  }
}

export function writeSubagent(projectId: string, record: SubagentRecord): void {
  const safeSubId = record.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const file = path.join(getProjectDir(projectId), 'subagents', `${safeSubId}.json`);
  writeJsonAtomic(file, record);
}

// ── Video Annotations (annotations.json) ─────────────────────────────────────

function normalizeProjectVideoPath(projectDir: string, rawVideoPath: string): string {
  const trimmed = (rawVideoPath || '').trim();
  if (!trimmed) return '';
  if (path.isAbsolute(trimmed)) {
    return path.resolve(trimmed);
  }
  const direct = path.resolve(projectDir, trimmed);
  if (fs.existsSync(direct)) {
    return direct;
  }
  if (!trimmed.includes('/') && !trimmed.includes('\\')) {
    const inOutput = path.resolve(projectDir, 'output', trimmed);
    if (fs.existsSync(inOutput)) {
      return inOutput;
    }
  }
  return direct;
}

function safeRealpath(targetPath: string): string {
  try {
    return fs.existsSync(targetPath) ? fs.realpathSync(targetPath) : targetPath;
  } catch {
    return targetPath;
  }
}

export function videoPathsMatch(projectDir: string, leftPath: string, rightPath: string): boolean {
  const normLeft = normalizeProjectVideoPath(projectDir, leftPath);
  const normRight = normalizeProjectVideoPath(projectDir, rightPath);
  if (!normLeft || !normRight) return false;
  if (normLeft === normRight) return true;
  if (safeRealpath(normLeft) === safeRealpath(normRight)) return true;

  const trimmedRight = rightPath.trim();
  if (
    !trimmedRight.includes('/') &&
    !trimmedRight.includes('\\') &&
    path.basename(normLeft) === trimmedRight
  ) {
    return true;
  }
  return false;
}

export function readAnnotations(projectId: string, videoPathFilter?: string): VideoAnnotation[] {
  const projectDir = getProjectDir(projectId);
  const file = path.join(projectDir, 'annotations.json');
  if (!fs.existsSync(file)) return [];
  try {
    const rawList = JSON.parse(fs.readFileSync(file, 'utf-8')) as VideoAnnotation[];
    const list = (Array.isArray(rawList) ? rawList : []).map((a) => {
      const normalizedVideoPath = normalizeProjectVideoPath(projectDir, a.videoPath) || a.videoPath;
      return {
        ...a,
        videoPath: normalizedVideoPath,
        videoName: a.videoName || path.basename(normalizedVideoPath),
        resolved: Boolean(a.resolved),
      };
    });
    const filtered = videoPathFilter?.trim()
      ? list.filter((a) => videoPathsMatch(projectDir, a.videoPath, videoPathFilter))
      : list;
    return filtered.sort((a, b) => a.startSec - b.startSec);
  } catch {
    return [];
  }
}

function writeAnnotations(projectId: string, list: VideoAnnotation[]): void {
  const file = path.join(getProjectDir(projectId), 'annotations.json');
  writeJsonAtomic(file, list);
}

export function createAnnotation(
  projectId: string,
  input: {
    videoPath: string;
    videoName?: string;
    type: 'point' | 'range';
    startSec: number;
    endSec?: number;
    tag: AnnotationTag;
    note: string;
  }
): VideoAnnotation {
  const projectDir = getProjectDir(projectId);
  const list = readAnnotations(projectId);
  const tag: AnnotationTag = ALLOWED_ANNOTATION_TAGS.includes(input.tag)
    ? input.tag
    : '画面/构图';
  const startSec = Math.max(0, Number(input.startSec) || 0);
  const endSec =
    input.type === 'range' && typeof input.endSec === 'number'
      ? Math.max(startSec, input.endSec)
      : undefined;
  const normalizedVideoPath = normalizeProjectVideoPath(projectDir, input.videoPath) || input.videoPath;

  const ann: VideoAnnotation = {
    id: generateId('ann'),
    videoPath: normalizedVideoPath,
    videoName: input.videoName || path.basename(normalizedVideoPath),
    type: input.type === 'range' ? 'range' : 'point',
    startSec: Math.round(startSec * 100) / 100,
    endSec: typeof endSec === 'number' ? Math.round(endSec * 100) / 100 : undefined,
    tag,
    note: input.note.trim(),
    resolved: false,
    createdAt: new Date().toISOString(),
  };

  list.push(ann);
  writeAnnotations(projectId, list);
  return ann;
}

export function updateAnnotation(
  projectId: string,
  annotationId: string,
  patch: Partial<Pick<VideoAnnotation, 'note' | 'tag' | 'startSec' | 'endSec' | 'resolved'>>
): VideoAnnotation | null {
  const list = readAnnotations(projectId);
  const idx = list.findIndex((a) => a.id === annotationId);
  if (idx < 0) return null;

  const cur = list[idx];
  const nextStartSec =
    typeof patch.startSec === 'number' && Number.isFinite(patch.startSec)
      ? Math.max(0, Math.round(patch.startSec * 100) / 100)
      : cur.startSec;
  const rawNextEndSec =
    typeof patch.endSec === 'number' && Number.isFinite(patch.endSec)
      ? Math.max(0, Math.round(patch.endSec * 100) / 100)
      : cur.endSec;
  const nextEndSec =
    typeof rawNextEndSec === 'number' ? Math.max(nextStartSec, rawNextEndSec) : undefined;

  const updated: VideoAnnotation = {
    ...cur,
    note:
      typeof patch.note === 'string' && patch.note.trim() ? patch.note.trim() : cur.note,
    tag: patch.tag && ALLOWED_ANNOTATION_TAGS.includes(patch.tag) ? patch.tag : cur.tag,
    startSec: nextStartSec,
    endSec: nextEndSec,
    resolved: typeof patch.resolved === 'boolean' ? patch.resolved : cur.resolved,
  };
  list[idx] = updated;
  writeAnnotations(projectId, list);
  return updated;
}

export function deleteAnnotation(projectId: string, annotationId: string): boolean {
  const list = readAnnotations(projectId);
  const next = list.filter((a) => a.id !== annotationId);
  if (next.length === list.length) return false;
  writeAnnotations(projectId, next);
  return true;
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function compileAnnotationsPrompt(
  projectId: string,
  annotationIds?: string[],
  extraInstruction?: string
): { prompt: string; annotationIds: string[]; count: number; annotations: VideoAnnotation[] } {
  const all = readAnnotations(projectId);
  const selected =
    annotationIds && annotationIds.length > 0
      ? all.filter((a) => annotationIds.includes(a.id))
      : all.filter((a) => !a.resolved);

  if (selected.length === 0) {
    return {
      prompt: extraInstruction?.trim() || '',
      annotationIds: [],
      count: 0,
      annotations: [],
    };
  }

  const videoNames = Array.from(new Set(selected.map((a) => a.videoName || path.basename(a.videoPath))));
  const lines: string[] = [
    '请根据以下视频审片批注进行**局部精准修改**（复用未改动片段与音频缓存，不要重跑全流程）：',
    `- 视频：${videoNames.map((n) => `\`${n}\``).join('、')}`,
  ];

  selected.forEach((ann, idx) => {
    const tc =
      ann.type === 'range' && typeof ann.endSec === 'number'
        ? `[${formatTimecode(ann.startSec)}–${formatTimecode(ann.endSec)}]`
        : `[${formatTimecode(ann.startSec)}]`;
    lines.push(`${idx + 1}. \`${tc}\`【${ann.tag}】(${ann.id}) ${ann.note}`);
  });

  if (extraInstruction?.trim()) {
    lines.push('', `补充要求：${extraInstruction.trim()}`);
  }

  return {
    prompt: lines.join('\n'),
    annotationIds: selected.map((a) => a.id),
    count: selected.length,
    annotations: selected,
  };
}

// ── Full Project Detail Hydration ────────────────────────────────────────────

export async function getProjectDetail(projectId: string): Promise<ProjectDetail | null> {
  const meta = readProjectMeta(projectId);
  if (!meta) return null;

  const dir = meta.workspaceDir;
  const [messages, subagents, media, files, videos, annotations] = await Promise.all([
    Promise.resolve(readChatMessages(projectId)),
    Promise.resolve(readSubagents(projectId)),
    Promise.resolve(readMediaManifest(dir)),
    Promise.resolve(scanWorkspaceFiles(dir)),
    scanGeneratedVideos(dir),
    Promise.resolve(readAnnotations(projectId)),
  ]);

  return {
    ...meta,
    messages,
    subagents,
    media,
    files,
    videos,
    annotations,
  };
}
