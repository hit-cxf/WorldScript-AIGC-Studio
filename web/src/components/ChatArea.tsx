import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  Film,
  Loader2,
  PanelRightOpen,
  Send,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type {
  ChatMessage,
  FileChipRef,
  FileKind,
  ProjectDetail,
  ToolCallRecord,
  VideoAnnotation,
} from '../types/api';
import {
  basenameOf,
  formatCostCny,
  formatDurationHuman,
  formatTimecode,
  formatTokens,
  inferFileKind,
  isUnplayableMovPath,
  normalizePathForCompare,
} from '../utils/format';

interface ChatAreaProps {
  project: ProjectDetail;
  modelName: string;
  draftMessage: string;
  onDraftMessageChange: (val: string) => void;
  attachedAnnotations: VideoAnnotation[];
  onDetachAnnotations: () => void;
  onSendMessage: (text: string, annotationIds?: string[]) => Promise<void>;
  onAbort: () => Promise<void>;
  onOpenFile: (path: string, name?: string) => void;
  onOpenVideoInEditor: (videoPath: string) => void;
  rightSidebarCollapsed: boolean;
  onExpandRightSidebar: () => void;
}

function fileIconFor(kind?: FileKind) {
  switch (kind) {
    case 'video':
      return <FileVideo className="h-3.5 w-3.5 shrink-0 text-[#e04f3e]" />;
    case 'image':
      return <FileImage className="h-3.5 w-3.5 shrink-0 text-[#d4a853]" />;
    case 'audio':
      return <FileAudio className="h-3.5 w-3.5 shrink-0 text-[#4ea88a]" />;
    case 'code':
    case 'json':
      return <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />;
    default:
      return <FileText className="h-3.5 w-3.5 shrink-0 text-[#aba599]" />;
  }
}

const FILE_EXT_REGEX =
  /(?:^|[\s(`"'[])((?:\/|[a-zA-Z0-9_.-]+\/)[a-zA-Z0-9_\u4e00-\u9fa5./-]+\.(?:mp4|mov|webm|png|jpg|jpeg|webp|wav|mp3|json|md|py|js|ts|log))/g;

function normalizeFilePathKey(rawPath: string): string {
  return normalizePathForCompare(rawPath);
}

function parentDirOf(rawPath: string): string {
  const parts = rawPath.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : '';
}

function extractInlineFileRefs(content: string, existing?: FileChipRef[]): FileChipRef[] {
  const map = new Map<string, FileChipRef>();
  for (const ref of existing ?? []) {
    const key = normalizeFilePathKey(ref.path);
    if (!map.has(key)) {
      map.set(key, {
        ...ref,
        name: ref.name || basenameOf(ref.path),
        kind: ref.kind ?? inferFileKind(ref.path),
      });
    }
  }
  let match: RegExpExecArray | null;
  FILE_EXT_REGEX.lastIndex = 0;
  while ((match = FILE_EXT_REGEX.exec(content)) !== null) {
    const rawPath = match[1];
    const key = normalizeFilePathKey(rawPath);
    const alreadyMatchedBySuffix =
      !rawPath.startsWith('/') &&
      Array.from(map.keys()).some((k) => k === key || k.endsWith(`/${rawPath}`));
    if (!map.has(key) && !alreadyMatchedBySuffix) {
      map.set(key, {
        path: rawPath,
        name: basenameOf(rawPath),
        kind: inferFileKind(rawPath),
      });
    }
  }
  return Array.from(map.values());
}

function isDeliverableOutputMp4(filePath: string, knownDeliverableKeys: Set<string>): boolean {
  const norm = normalizeFilePathKey(filePath);
  const lower = norm.toLowerCase();
  if (!lower.endsWith('.mp4') || isUnplayableMovPath(filePath)) return false;
  if (lower.includes('/media/') || lower.startsWith('media/')) return false;
  if (/base_scroll/i.test(basenameOf(norm))) return false;
  if (knownDeliverableKeys.has(norm)) return true;
  return /(^|\/)output\/[^/]+\.mp4$/i.test(norm);
}

function deliverableBadgeFor(name: string): { label: string; rank: number; isVertical: boolean } {
  const lower = name.toLowerCase();
  const isVertical = lower.includes('9x16') || lower.includes('9_16') || name.includes('竖屏');
  const isCompressed =
    lower.includes('compressed') || lower.includes('share') || name.includes('压缩') || name.includes('分享');
  const aspect = isVertical ? '9:16' : '16:9';
  const variant = isCompressed ? '分享' : '母带';
  const rank = (isVertical ? 10 : 0) + (isCompressed ? 1 : 0);
  return { label: `${aspect} ${variant}`, rank, isVertical };
}

function isKeyQaOrBlueprint(ref: FileChipRef): 'qa' | 'blueprint' | null {
  const norm = ref.path.replace(/\\/g, '/').toLowerCase();
  const nameLower = (ref.name || basenameOf(ref.path)).toLowerCase();
  const kind = ref.kind ?? inferFileKind(ref.path);
  if (kind === 'image' && nameLower.includes('contact_sheet')) {
    return 'qa';
  }
  if (nameLower === 'blueprint.json' && !norm.includes('/pipelines/')) {
    return 'blueprint';
  }
  return null;
}

const MessageFileChips: React.FC<{
  fileRefs: FileChipRef[];
  knownDeliverableKeys: Set<string>;
  onOpenFile: (path: string, name?: string) => void;
  onOpenVideoInEditor: (videoPath: string) => void;
}> = ({ fileRefs, knownDeliverableKeys, onOpenFile, onOpenVideoInEditor }) => {
  const [auxExpanded, setAuxExpanded] = useState(false);

  const { primaryDeliverables, primaryQaAndBlueprint, auxChips, nameCounts } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ref of fileRefs) {
      const name = ref.name || basenameOf(ref.path);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    const deliverables: Array<{ ref: FileChipRef; badge: ReturnType<typeof deliverableBadgeFor> }> = [];
    const qaAndBp: Array<{ ref: FileChipRef; tag: 'qa' | 'blueprint' }> = [];
    const aux: FileChipRef[] = [];

    for (const ref of fileRefs) {
      if (isDeliverableOutputMp4(ref.path, knownDeliverableKeys)) {
        deliverables.push({ ref, badge: deliverableBadgeFor(ref.name) });
      } else {
        const keyTag = isKeyQaOrBlueprint(ref);
        if (keyTag) {
          qaAndBp.push({ ref, tag: keyTag });
        } else {
          aux.push(ref);
        }
      }
    }

    deliverables.sort((a, b) => a.badge.rank - b.badge.rank);
    qaAndBp.sort((a, b) => (a.tag === 'qa' ? 0 : 1) - (b.tag === 'qa' ? 0 : 1));

    return {
      primaryDeliverables: deliverables,
      primaryQaAndBlueprint: qaAndBp,
      auxChips: aux,
      nameCounts: counts,
    };
  }, [fileRefs, knownDeliverableKeys]);

  const formatDisplayName = (ref: FileChipRef) => {
    const base = ref.name || basenameOf(ref.path);
    if ((nameCounts.get(base) ?? 0) > 1) {
      const parent = parentDirOf(ref.path);
      if (parent) return `${parent}/${base}`;
    }
    return base;
  };

  const hasPrimary = primaryDeliverables.length > 0 || primaryQaAndBlueprint.length > 0;
  // If there are no primary deliverables, show up to 6 auxiliary chips inline before collapsing
  const inlineAuxCount = hasPrimary ? 0 : auxChips.length <= 6 ? auxChips.length : 6;
  const visibleInlineAux = auxChips.slice(0, inlineAuxCount);
  const collapsedAux = auxChips.slice(inlineAuxCount);

  return (
    <div className="mt-2.5 space-y-2">
      {/* Primary Deliverable Output MP4s */}
      {primaryDeliverables.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {primaryDeliverables.map(({ ref, badge }) => (
            <div
              key={ref.path}
              className="inline-flex max-w-full items-center gap-1 rounded-xl border border-[#d4a853]/28 bg-[#181c24] p-1 pr-1.5 shadow-xs"
            >
              <button
                type="button"
                onClick={() => onOpenFile(ref.path, ref.name)}
                title={`在右侧预览 ${ref.path}`}
                className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-[11.5px] text-[#f5f0e6] transition-colors hover:bg-[#d4a853]/12"
              >
                {fileIconFor('video')}
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    badge.isVertical
                      ? 'bg-sky-500/18 text-sky-300'
                      : 'bg-[#d4a853]/20 text-[#f0cc82]'
                  }`}
                >
                  {badge.label}
                </span>
                <span className="max-w-[280px] truncate font-mono sm:max-w-[320px]">
                  {formatDisplayName(ref)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenVideoInEditor(ref.path)}
                title="发送到视频编辑器审片批注"
                className="shrink-0 rounded-lg border border-[#e04f3e]/35 bg-[#e04f3e]/14 px-2 py-0.5 text-[10.5px] font-medium text-[#f5978b] transition-colors hover:bg-[#e04f3e] hover:text-white"
              >
                审片批注
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Key QA Contact Sheets, Blueprint, and Inline / Expandable Intermediate Artifacts */}
      {(primaryQaAndBlueprint.length > 0 || visibleInlineAux.length > 0 || collapsedAux.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {primaryQaAndBlueprint.map(({ ref, tag }) => {
            const kind = ref.kind ?? inferFileKind(ref.path);
            return (
              <button
                key={ref.path}
                type="button"
                onClick={() => onOpenFile(ref.path, ref.name)}
                title={`在右侧预览 ${ref.path}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.11] bg-[#181c24] px-2.5 py-1 text-[11.5px] text-[#ebe6dc] transition-all hover:border-[#d4a853]/55 hover:bg-[#d4a853]/12"
              >
                {fileIconFor(kind)}
                <span className="rounded bg-white/[0.06] px-1 py-0.5 text-[9.5px] text-[#c7c0b3]">
                  {tag === 'qa' ? 'QA 质检' : '蓝图'}
                </span>
                <span className="max-w-[240px] truncate font-mono">{formatDisplayName(ref)}</span>
              </button>
            );
          })}

          {visibleInlineAux.map((ref) => {
            const kind = ref.kind ?? inferFileKind(ref.path);
            return (
              <button
                key={ref.path}
                type="button"
                onClick={() => onOpenFile(ref.path, ref.name)}
                title={`在右侧预览 ${ref.path}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#181c24] px-2.5 py-1 text-[11.5px] text-[#ebe6dc] transition-all hover:border-[#d4a853]/55 hover:bg-[#d4a853]/12"
              >
                {fileIconFor(kind)}
                <span className="max-w-[220px] truncate font-mono">{formatDisplayName(ref)}</span>
              </button>
            );
          })}

          {collapsedAux.length > 0 && (
            <button
              type="button"
              onClick={() => setAuxExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-white/[0.14] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[#a9a398] transition-colors hover:border-[#d4a853]/45 hover:bg-[#d4a853]/10 hover:text-[#f5f0e6]"
            >
              {auxExpanded ? (
                <>
                  <ChevronDown className="h-3 w-3 text-[#d4a853]" />
                  收起其余 {collapsedAux.length} 个中间产物
                </>
              ) : (
                <>+ 展开其余 {collapsedAux.length} 个中间产物</>
              )}
            </button>
          )}
        </div>
      )}

      {/* Expanded Auxiliary / Intermediate Artifacts */}
      {auxExpanded && collapsedAux.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/[0.06] bg-[#12151c]/90 p-2.5">
          {collapsedAux.map((ref) => {
            const kind = ref.kind ?? inferFileKind(ref.path);
            return (
              <button
                key={ref.path}
                type="button"
                onClick={() => onOpenFile(ref.path, ref.name)}
                title={`在右侧预览 ${ref.path}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#171b23] px-2 py-1 text-[11px] text-[#cfc9bd] transition-all hover:border-[#d4a853]/50 hover:bg-[#d4a853]/10 hover:text-[#f5f0e6]"
              >
                {fileIconFor(kind)}
                <span className="max-w-[230px] truncate font-mono">{formatDisplayName(ref)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const ThinkingAccordion: React.FC<{ thinking: string; isStreaming?: boolean }> = ({
  thinking,
  isStreaming,
}) => {
  const [open, setOpen] = useState(Boolean(isStreaming));
  const prevStreamingRef = useRef(Boolean(isStreaming));

  useEffect(() => {
    if (prevStreamingRef.current && !isStreaming) {
      setOpen(false);
    } else if (!prevStreamingRef.current && isStreaming) {
      setOpen(true);
    }
    prevStreamingRef.current = Boolean(isStreaming);
  }, [isStreaming]);

  return (
    <div className="mb-2.5 overflow-hidden rounded-xl border border-[#d4a853]/20 bg-[#d4a853]/[0.04]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] text-[#dfba6d] transition-colors hover:bg-[#d4a853]/[0.06]"
      >
        <span className="flex items-center gap-2 font-medium">
          <Brain className={`h-3.5 w-3.5 ${isStreaming ? 'animate-pulse' : ''}`} />
          <span>{isStreaming ? '正在深度思考与规划…' : '思考与推理过程'}</span>
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="max-h-56 overflow-y-auto border-t border-[#d4a853]/15 px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-[#c2b8a3]">
          {thinking}
        </div>
      )}
    </div>
  );
};

const ToolCallAccordion: React.FC<{
  tool: ToolCallRecord;
  onOpenFile: (path: string, name?: string) => void;
}> = ({ tool, onOpenFile }) => {
  const [open, setOpen] = useState(tool.status === 'running');

  const statusIcon =
    tool.status === 'running' ? (
      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d4a853]" />
    ) : tool.status === 'error' ? (
      <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
    ) : (
      <CheckCircle2 className="h-3.5 w-3.5 text-[#4ea88a]" />
    );

  const formattedParams = useMemo(() => {
    if (!tool.params) return '';
    if (typeof tool.params === 'string') return tool.params;
    try {
      return JSON.stringify(tool.params, null, 2);
    } catch {
      return String(tool.params);
    }
  }, [tool.params]);

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#13161c]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-white/[0.03]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {statusIcon}
          <Wrench className="h-3 w-3 shrink-0 text-[#8d887e]" />
          <span className="truncate font-mono text-[12px] font-medium text-[#ebe6dc]">
            {tool.name}
          </span>
          {tool.outputSummary && !open && (
            <span className="hidden truncate text-[11.5px] text-[#847e74] sm:inline">
              — {tool.outputSummary}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {typeof tool.durationMs === 'number' && (
            <span className="font-mono text-[10.5px] text-[#7c776e]">
              {tool.durationMs < 1000
                ? `${tool.durationMs}ms`
                : `${(tool.durationMs / 1000).toFixed(1)}s`}
            </span>
          )}
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#7c776e]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-[#7c776e]" />
          )}
        </div>
      </button>

      {open && (
        <div className="space-y-2.5 border-t border-white/[0.06] bg-[#0e1015] px-3 py-2.5 text-[11.5px]">
          {formattedParams && (
            <div>
              <div className="mb-1 text-[10px] font-medium tracking-wider text-[#757068] uppercase">
                调用参数
              </div>
              <pre className="max-h-36 overflow-auto rounded-lg border border-white/[0.06] bg-[#14171e] p-2 font-mono text-[11px] text-[#c7c0b3]">
                {formattedParams}
              </pre>
            </div>
          )}
          {tool.outputSummary && (
            <div>
              <div className="mb-1 text-[10px] font-medium tracking-wider text-[#757068] uppercase">
                输出摘要
              </div>
              <div className="max-h-40 overflow-auto rounded-lg border border-white/[0.06] bg-[#14171e] p-2 font-mono text-[11px] whitespace-pre-wrap text-[#dfd8cc]">
                {tool.outputSummary}
              </div>
            </div>
          )}
          {tool.fileRefs && tool.fileRefs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {tool.fileRefs.map((ref) => (
                <button
                  key={ref.path}
                  type="button"
                  onClick={() => onOpenFile(ref.path, ref.name)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 py-1 text-[11px] text-[#ebe6dc] transition-colors hover:border-[#d4a853]/55 hover:bg-[#d4a853]/12"
                >
                  {fileIconFor(ref.kind ?? inferFileKind(ref.path))}
                  <span className="max-w-[180px] truncate font-mono">{ref.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const STARTER_SUGGESTIONS = [
  '以北宋泥金宫廷风，制作一支 2 分钟的《苏东坡的一生》立体书混剪（16:9 + 9:16 双画幅），自动搜集央视纪录片与经典影视原声并提纯人声。',
  '用现代纸艺手账风制作一支人物编年史立体书视频，先检索 B站/YouTube 高清舞台访谈片段并列出素材候选供我确认。',
  '检查当前项目渲染出的成片 QA 关键帧与音频响度，确认无台标、无截断字幕，且响度达标 -16 LUFS。',
];

export const ChatArea: React.FC<ChatAreaProps> = ({
  project,
  modelName,
  draftMessage,
  onDraftMessageChange,
  attachedAnnotations,
  onDetachAnnotations,
  onSendMessage,
  onAbort,
  onOpenFile,
  onOpenVideoInEditor,
  rightSidebarCollapsed,
  onExpandRightSidebar,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [sending, setSending] = useState(false);
  const [liveElapsedSec, setLiveElapsedSec] = useState(project.stats.elapsedSec || 0);

  const isRunning = project.status === 'running';

  const knownDeliverableKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const v of project.videos) {
      if (v.path && !isUnplayableMovPath(v.path)) {
        keys.add(normalizeFilePathKey(v.path));
      }
    }
    return keys;
  }, [project.videos]);

  useEffect(() => {
    setLiveElapsedSec(project.stats.elapsedSec || 0);
  }, [project.id, project.stats.elapsedSec]);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setLiveElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [project.messages, project.id]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (!draftMessage) {
      ta.style.height = '';
      return;
    }
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 180)}px`;
  }, [draftMessage]);

  const handleSubmit = async () => {
    const trimmed = draftMessage.trim();
    if (!trimmed || sending || isRunning) return;
    setSending(true);
    const annIds = attachedAnnotations.map((a) => a.id);
    try {
      await onSendMessage(trimmed, annIds.length > 0 ? annIds : undefined);
      onDraftMessageChange('');
      if (annIds.length > 0) onDetachAnnotations();
    } finally {
      setSending(false);
    }
  };

  const renderMessage = (msg: ChatMessage) => {
    const isUser = msg.role === 'user';
    const fileRefs = extractInlineFileRefs(msg.content, msg.fileRefs);

    if (isUser) {
      return (
        <div key={msg.id} className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-[#e04f3e]/25 bg-gradient-to-br from-[#231b1d] to-[#1a181e] px-4 py-3 shadow-sm">
            {msg.attachedAnnotationIds && msg.attachedAnnotationIds.length > 0 && (
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#d4a853]/35 bg-[#d4a853]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#e9c579]">
                <Film className="h-3 w-3" />
                已关联 {msg.attachedAnnotationIds.length} 条视频审片批注
              </div>
            )}
            <div className="text-[13.5px] leading-relaxed whitespace-pre-wrap text-[#f6f1e7]">
              {msg.content}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div key={msg.id} className="flex items-start gap-3">
        <BrandLogo
          size={28}
          active={Boolean(msg.isStreaming)}
          title="WorldScript · 我思 Agent"
          className="mt-0.5 shrink-0"
        />
        <div className="min-w-0 flex-1">
          {msg.thinking && (
            <ThinkingAccordion
              thinking={msg.thinking}
              isStreaming={Boolean(msg.isStreaming && !msg.content)}
            />
          )}

          {msg.toolCalls && msg.toolCalls.length > 0 && (
            <div className="mb-2.5 space-y-1.5">
              {msg.toolCalls.map((tool) => (
                <ToolCallAccordion key={tool.id} tool={tool} onOpenFile={onOpenFile} />
              ))}
            </div>
          )}

          {msg.content && (
            <div className="studio-markdown rounded-2xl rounded-tl-sm border border-white/[0.06] bg-[#161920] px-4 py-3">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
              {msg.isStreaming && (
                <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-[#e04f3e] align-middle" />
              )}
            </div>
          )}

          {!msg.content && msg.isStreaming && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-white/[0.07] bg-[#161920] px-3.5 py-2 text-[12px] text-[#9b958b]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e04f3e]" />
              Agent 正在执行管线任务…
            </div>
          )}

          {/* Structured Clickable File Chips (Deliverables + Key QA pinned, Intermediates collapsed) */}
          {fileRefs.length > 0 && (
            <MessageFileChips
              fileRefs={fileRefs}
              knownDeliverableKeys={knownDeliverableKeys}
              onOpenFile={onOpenFile}
              onOpenVideoInEditor={onOpenVideoInEditor}
            />
          )}

          {msg.usage &&
            ((msg.usage.outputTokens ?? 0) > 0 || (msg.usage.costCny ?? 0) > 0) && (
              <div className="mt-1.5 flex items-center gap-3 pl-1 font-mono text-[10.5px] text-[#6d685f]">
                {(msg.usage.outputTokens ?? 0) > 0 && (
                  <span>
                    {formatTokens((msg.usage.inputTokens ?? 0) + (msg.usage.outputTokens ?? 0))} tok
                  </span>
                )}
                {(msg.usage.costCny !== undefined || msg.usage.costUsd !== undefined) && (
                  <span>{formatCostCny(msg.usage.costCny, msg.usage.costUsd)}</span>
                )}
              </div>
            )}
        </div>
      </div>
    );
  };

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col bg-[#0f1115]">
      {/* Chat Workspace Header — crisp single row at 1440px */}
      <header className="flex shrink-0 flex-nowrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#13161c]/85 px-4 py-2.5 backdrop-blur-md">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h1
            title={project.title}
            className="min-w-0 truncate text-[14px] font-semibold text-[#f5f0e6]"
          >
            {project.title}
          </h1>
          <span className="shrink-0 whitespace-nowrap rounded-md border border-[#d4a853]/25 bg-[#d4a853]/12 px-1.5 py-0.5 text-[10.5px] font-medium text-[#e4bd6d]">
            {project.pipelineName ||
              (project.pipelineId === 'papercraft-remix' ? '立体书混剪' : project.pipelineId)}
          </span>
          <span className="hidden shrink-0 whitespace-nowrap rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-[#9b958b] xl:inline-block">
            {project.aspectRatio === 'both' ? '16:9 + 9:16' : project.aspectRatio}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Live Cost & Elapsed Time Telemetry Pill */}
          <div
            title="实时能耗与耗时统计（国产大模型高性价比编排）"
            className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-white/[0.09] bg-[#0f1115] px-2.5 py-1 text-[11px]"
          >
            <span className="hidden items-center gap-1 font-mono text-[#a9a398] lg:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isRunning ? 'bg-[#e04f3e] animate-pulse-dot' : 'bg-[#4ea88a]'
                }`}
              />
              {modelName}
            </span>
            <span className="hidden h-3 w-px bg-white/[0.09] lg:inline-block" />
            <span className="inline-flex items-center gap-1 font-mono text-[#e5be70]">
              <Coins className="h-3 w-3" />
              {formatCostCny(project.stats.totalCostCny, project.stats.totalCostUsd)}
            </span>
            <span className="h-3 w-px bg-white/[0.09]" />
            <span className="inline-flex items-center gap-1 font-mono text-[#cfc9bd]">
              <Clock className="h-3 w-3 text-[#8d887e]" />
              {formatDurationHuman(liveElapsedSec)}
            </span>
            {project.stats.totalTokens > 0 && (
              <>
                <span className="hidden h-3 w-px bg-white/[0.09] lg:inline-block" />
                <span className="hidden font-mono text-[#8d887e] lg:inline-block">
                  {formatTokens(project.stats.totalTokens)} tok
                </span>
              </>
            )}
          </div>

          {rightSidebarCollapsed && (
            <button
              type="button"
              onClick={onExpandRightSidebar}
              title="展开右侧工作室面板"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[12px] text-[#ebe6dc] transition-colors hover:border-[#d4a853]/45 hover:bg-white/[0.08]"
            >
              <PanelRightOpen className="h-3.5 w-3.5 text-[#d4a853]" />
              <span className="hidden sm:inline">工作室面板</span>
            </button>
          )}
        </div>
      </header>

      {/* Messages Feed */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto max-w-[820px] space-y-5">
          {project.messages.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-white/[0.07] bg-[#151820] p-6 text-center">
              <div className="flex justify-center">
                <BrandLogo size={44} intro />
              </div>
              <h2 className="mt-3.5 text-[15.5px] font-semibold text-[#f5f0e6]">
                开始你的立体书视频创作对话
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-[#928c82]">
                描述你想制作的人物编年史、经典影视混剪主题或画面风格，Agent 将自动调度子智能体完成搜片、人声提纯、3D 立体书渲染与母带混音。
              </p>

              <div className="mt-5 grid grid-cols-1 gap-2 text-left">
                {STARTER_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onDraftMessageChange(s)}
                    className="rounded-xl border border-white/[0.07] bg-[#11141a] px-3.5 py-2.5 text-[12px] leading-relaxed text-[#cfc9bd] transition-all hover:border-[#d4a853]/40 hover:bg-[#191d27] hover:text-white"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            project.messages.map(renderMessage)
          )}
        </div>
      </div>

      {/* Input Composer */}
      <div className="shrink-0 border-t border-white/[0.07] bg-[#13161c]/90 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto max-w-[820px]">
          {/* Attached Video Annotations Banner */}
          {attachedAnnotations.length > 0 && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#d4a853]/35 bg-[#d4a853]/10 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2 text-[12px] text-[#f0cc82]">
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-medium">
                  已附带 {attachedAnnotations.length} 条视频审片批注：
                  {attachedAnnotations
                    .slice(0, 2)
                    .map((a) => `[${formatTimecode(a.startSec)} ${a.tag}]`)
                    .join('、')}
                  {attachedAnnotations.length > 2 ? ' 等' : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={onDetachAnnotations}
                title="移除批注关联"
                className="rounded p-1 text-[#d4a853] hover:bg-white/[0.08]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="relative flex items-end gap-2 rounded-2xl border border-white/[0.1] bg-[#0f1115] p-2.5 transition-colors focus-within:border-[#d4a853]/55">
            <textarea
              ref={textareaRef}
              rows={2}
              value={draftMessage}
              onChange={(e) => onDraftMessageChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={
                isRunning
                  ? 'Agent 执行中，点击右侧停止按钮可中止…'
                  : '输入创作要求、剧本微调指令，或导入右侧审片批注…'
              }
              className="max-h-[180px] min-h-[44px] flex-1 resize-none overflow-y-auto bg-transparent px-1.5 py-1 text-[13.5px] leading-snug text-[#f5f0e6] placeholder-[#615c54] outline-none"
            />

            {isRunning ? (
              <button
                type="button"
                onClick={() => void onAbort()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/18 px-3.5 text-[12.5px] font-medium text-rose-200 transition-colors hover:bg-rose-500 hover:text-white"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                停止生成
              </button>
            ) : (
              <button
                type="button"
                disabled={!draftMessage.trim() || sending}
                onClick={() => void handleSubmit()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] px-4 text-[12.5px] font-medium text-white shadow-[0_6px_16px_-6px_rgba(224,79,62,0.85)] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                发送
              </button>
            )}
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[10.5px] text-[#6d685f]">
            <span className="truncate">Enter 发送 · Shift + Enter 换行 · 点击文件标签右侧直接预览</span>
            <span className="hidden shrink-0 sm:inline">支持多轮定向外科手术式精修</span>
          </div>
        </div>
      </div>
    </main>
  );
};
