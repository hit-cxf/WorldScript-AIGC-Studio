import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  FileAudio,
  FileCode2,
  FileImage,
  FileText,
  FileVideo,
  Film,
  FolderOpen,
  Loader2,
  Maximize2,
  RotateCcw,
  Scissors,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiClient, buildFileStreamUrl } from '../api/client';
import type { FileKind, FilePreviewResponse, WorkspaceFileItem } from '../types/api';
import {
  basenameOf,
  formatBytes,
  inferFileKind,
  isUnplayableMovPath,
  normalizePathForCompare,
} from '../utils/format';

interface FilePreviewPanelProps {
  files: WorkspaceFileItem[];
  selectedPath: string | null;
  selectedName?: string;
  onSelectFile: (path: string, name?: string) => void;
  onSendToVideoEditor: (videoPath: string) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  output: '成片输出',
  qa: 'QA 质检',
  media: '素材切片',
  assets: '装裱美术',
  scripts: '脚本与蓝图',
  other: '其他文件',
};

function fileIcon(kind: FileKind) {
  switch (kind) {
    case 'video':
      return <FileVideo className="h-3.5 w-3.5 text-[#e04f3e]" />;
    case 'image':
      return <FileImage className="h-3.5 w-3.5 text-[#d4a853]" />;
    case 'audio':
      return <FileAudio className="h-3.5 w-3.5 text-[#4ea88a]" />;
    case 'json':
    case 'code':
      return <FileCode2 className="h-3.5 w-3.5 text-sky-400" />;
    default:
      return <FileText className="h-3.5 w-3.5 text-[#a9a398]" />;
  }
}

function toCleanRelativePath(fileMeta: WorkspaceFileItem | null, fullPath: string | null): string {
  if (fileMeta?.relativePath) return fileMeta.relativePath;
  if (!fullPath) return '';
  const norm = fullPath.replace(/\\/g, '/');
  const projMatch = /\/proj_[^/]+\/(.+)$/.exec(norm);
  if (projMatch) return projMatch[1];
  const parts = norm.split('/').filter(Boolean);
  if (parts.length >= 2) return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  return basenameOf(fullPath);
}

export const FilePreviewPanel: React.FC<FilePreviewPanelProps> = ({
  files,
  selectedPath,
  selectedName,
  onSelectFile,
  onSendToVideoEditor,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [previewData, setPreviewData] = useState<FilePreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoPlaybackError, setVideoPlaybackError] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [mdRawMode, setMdRawMode] = useState(false);

  const activeFileMeta = useMemo(() => {
    if (!selectedPath) return null;
    const normSel = normalizePathForCompare(selectedPath);
    return (
      files.find(
        (f) =>
          f.path === selectedPath ||
          f.relativePath === selectedPath ||
          normalizePathForCompare(f.path) === normSel ||
          (normSel && normalizePathForCompare(f.path).endsWith(`/${normSel}`))
      ) ?? null
    );
  }, [files, selectedPath]);

  const resolvedPath = activeFileMeta?.path ?? selectedPath;
  const resolvedName =
    activeFileMeta?.name ?? selectedName ?? (resolvedPath ? basenameOf(resolvedPath) : '');
  const displayRelPath = toCleanRelativePath(activeFileMeta, resolvedPath);
  const resolvedKind: FileKind =
    previewData?.kind ??
    activeFileMeta?.kind ??
    (resolvedPath ? inferFileKind(resolvedPath) : 'other');
  const isMovVideo = resolvedKind === 'video' && isUnplayableMovPath(resolvedPath ?? '');

  useEffect(() => {
    setZoom(1);
    setMdRawMode(false);
    setError(null);
    setVideoPlaybackError(false);
    setPreviewData(null);

    if (!resolvedPath) return;

    const kind = inferFileKind(resolvedPath);
    if (kind === 'video' || kind === 'image' || kind === 'audio') {
      setPreviewData({
        path: resolvedPath,
        name: basenameOf(resolvedPath),
        kind,
        streamUrl: buildFileStreamUrl(resolvedPath),
      });
      return;
    }

    let cancelled = false;
    setLoading(true);
    apiClient
      .previewFile(resolvedPath)
      .then((res) => {
        if (!cancelled) setPreviewData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载文件内容失败');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedPath]);

  const groupedFiles = useMemo(() => {
    const map = new Map<string, WorkspaceFileItem[]>();
    for (const f of files) {
      const cat = f.category || 'other';
      const arr = map.get(cat) ?? [];
      arr.push(f);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [files]);

  const handleCopy = async () => {
    if (!previewData?.content) return;
    try {
      await navigator.clipboard.writeText(previewData.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const formattedText = useMemo(() => {
    if (!previewData?.content) return '';
    if (resolvedKind === 'json') {
      try {
        return JSON.stringify(JSON.parse(previewData.content), null, 2);
      } catch {
        return previewData.content;
      }
    }
    return previewData.content;
  }, [previewData?.content, resolvedKind]);

  return (
    <div className="flex h-full flex-col">
      {/* Top File Selector Bar */}
      <div className="shrink-0 border-b border-white/[0.07] bg-[#14171e] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${
              drawerOpen
                ? 'border-[#d4a853]/55 bg-[#d4a853]/15 text-[#f0cc82]'
                : 'border-white/[0.09] bg-[#0f1115] text-[#cfc9bd] hover:border-white/[0.18]'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#d4a853]" />
            项目文件树 ({files.length})
          </button>

          {resolvedPath && (
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
              {/* Single clean "Send to Video Editor" button for browser-playable videos */}
              {resolvedKind === 'video' && !isMovVideo && (
                <button
                  type="button"
                  onClick={() => onSendToVideoEditor(resolvedPath)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#e04f3e] px-2.5 py-1 text-[11px] font-medium text-white shadow-sm transition-colors hover:bg-[#ea6151]"
                >
                  <Scissors className="h-3 w-3" />
                  发送到视频编辑器批注
                </button>
              )}

              {resolvedKind === 'image' && (
                <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0f1115] p-0.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    title="缩小"
                    className="rounded p-1 text-[#a9a398] hover:bg-white/[0.08] hover:text-white"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[40px] text-center font-mono text-[10.5px] text-[#cfc9bd]">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                    title="放大"
                    className="rounded p-1 text-[#a9a398] hover:bg-white/[0.08] hover:text-white"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    title="重置缩放"
                    className="rounded p-1 text-[#a9a398] hover:bg-white/[0.08] hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              )}

              {previewData?.content && (
                <>
                  {resolvedKind === 'markdown' && (
                    <button
                      type="button"
                      onClick={() => setMdRawMode((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-[#0f1115] px-2 py-1 text-[11px] text-[#cfc9bd] hover:text-white"
                    >
                      <Code2 className="h-3 w-3" />
                      {mdRawMode ? '渲染' : '源码'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.09] bg-[#0f1115] px-2 py-1 text-[11px] text-[#cfc9bd] hover:border-[#d4a853]/45 hover:text-white"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-[#4ea88a]" />
                        已复制
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        复制
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Project File Tree Drawer */}
        {drawerOpen && (
          <div className="mt-2.5 max-h-56 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0e1015] p-2">
            {files.length === 0 ? (
              <div className="py-4 text-center text-[11.5px] text-[#78736a]">
                当前项目工作区尚无生成文件
              </div>
            ) : (
              <div className="space-y-2.5">
                {groupedFiles.map(([cat, list]) => (
                  <div key={cat}>
                    <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-[#78736a] uppercase">
                      {CATEGORY_LABELS[cat] || cat} ({list.length})
                    </div>
                    <div className="space-y-0.5">
                      {list.map((f) => {
                        const active = f.path === resolvedPath;
                        return (
                          <button
                            key={f.path}
                            type="button"
                            onClick={() => {
                              onSelectFile(f.path, f.name);
                              setDrawerOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                              active
                                ? 'bg-[#d4a853]/15 text-[#f7f2e8]'
                                : 'text-[#c3bdb1] hover:bg-white/[0.05]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {fileIcon(f.kind)}
                              <span className="truncate font-mono">{f.relativePath || f.name}</span>
                            </span>
                            {f.sizeBytes ? (
                              <span className="shrink-0 font-mono text-[10px] text-[#757068]">
                                {formatBytes(f.sizeBytes)}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Filename Breadcrumb */}
        {resolvedPath && (
          <div
            title={displayRelPath || resolvedPath}
            className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[#0f1115] px-2.5 py-1.5"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              {fileIcon(resolvedKind)}
              <span className="truncate font-mono text-[11.5px] font-medium text-[#ebe6dc]">
                {resolvedName}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-[#78736a]">
              {activeFileMeta?.sizeBytes ? formatBytes(activeFileMeta.sizeBytes) : resolvedKind.toUpperCase()}
            </span>
          </div>
        )}
      </div>

      {/* Main Preview Stage */}
      <div className="flex-1 overflow-auto bg-[#0c0e13] p-4">
        {!resolvedPath ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03] text-[#78736a]">
              <Maximize2 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-[13.5px] font-medium text-[#e6e0d5]">点击任意文件即可实时预览</h3>
            <p className="mt-1.5 max-w-[270px] text-[12px] leading-relaxed text-[#7f7a71]">
              支持视频播放、高清图片缩放（审看 QA 帧与坐标网格）、Demucs 人声音频试听以及代码/蓝图文档查阅。
            </p>
            {files.length > 0 && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-[#d4a853]/35 bg-[#d4a853]/12 px-3.5 py-1.5 text-[12px] font-medium text-[#ebca7f] hover:bg-[#d4a853]/20"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                浏览项目文件树 ({files.length})
              </button>
            )}
          </div>
        ) : loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-[12.5px] text-[#9b958b]">
            <Loader2 className="h-4 w-4 animate-spin text-[#d4a853]" />
            正在读取文件预览…
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-[12.5px] text-rose-200">
            <div className="font-medium">无法预览此文件</div>
            <p className="mt-1 text-[11.5px] opacity-85">{error}</p>
            <p className="mt-2 font-mono text-[11px] text-rose-300/75">{displayRelPath || resolvedPath}</p>
          </div>
        ) : resolvedKind === 'video' ? (
          <div className="flex flex-col items-center gap-3">
            {isMovVideo || videoPlaybackError ? (
              <div className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-5 py-10 text-center text-[12.5px] text-rose-200">
                <AlertCircle className="h-6 w-6 text-rose-400" />
                <div className="font-medium">
                  {isMovVideo
                    ? '此文件为 ProRes 透明通道母带 (.mov)，浏览器不支持直接播放'
                    : '当前视频无法在浏览器中直接解码播放'}
                </div>
                <p className="max-w-sm text-[11.5px] text-rose-200/80">
                  请在「素材库」中使用 MP4 源片行内试播，或在「项目文件树」中选择成片输出 (.mp4)。
                </p>
              </div>
            ) : (
              <video
                key={resolvedPath}
                src={buildFileStreamUrl(resolvedPath)}
                controls
                playsInline
                onError={() => setVideoPlaybackError(true)}
                className="max-h-[64vh] w-full rounded-xl border border-white/[0.08] bg-black shadow-xl"
              />
            )}
            <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#14171e] px-3.5 py-2 text-[12px]">
              <div className="flex min-w-0 items-center gap-2 text-[#a9a398]">
                <Film className="h-4 w-4 shrink-0 text-[#e04f3e]" />
                <span title={resolvedPath} className="truncate font-mono text-[11px] text-[#cfc9bd]">
                  {displayRelPath}
                </span>
              </div>
              {activeFileMeta?.sizeBytes ? (
                <span className="shrink-0 font-mono text-[10.5px] text-[#78736a]">
                  {formatBytes(activeFileMeta.sizeBytes)}
                </span>
              ) : null}
            </div>
          </div>
        ) : resolvedKind === 'image' ? (
          <div className="h-full min-h-[260px] w-full overflow-auto rounded-xl border border-white/[0.07] bg-[#090b0f] p-4">
            <div
              className={
                zoom <= 1
                  ? 'flex min-h-full w-full items-center justify-center'
                  : 'inline-block min-w-full align-top'
              }
            >
              <img
                src={buildFileStreamUrl(resolvedPath)}
                alt={resolvedName}
                onClick={() => setZoom((z) => (z === 1 ? 1.5 : z < 2 ? 2 : 1))}
                style={
                  zoom === 1
                    ? undefined
                    : {
                        width: `${Math.round(zoom * 100)}%`,
                        maxWidth: 'none',
                      }
                }
                className={`block shrink-0 rounded-lg transition-all duration-150 ${
                  zoom === 1
                    ? 'max-h-[68vh] max-w-full cursor-zoom-in object-contain'
                    : zoom < 1
                      ? 'h-auto cursor-zoom-in object-contain'
                      : 'h-auto cursor-zoom-out'
                }`}
              />
            </div>
          </div>
        ) : resolvedKind === 'audio' ? (
          <div className="mx-auto mt-8 max-w-md rounded-2xl border border-white/[0.09] bg-[#151821] p-6 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#4ea88a]/35 bg-[#4ea88a]/15 text-[#7ad3b5]">
                <FileAudio className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold text-[#f5f0e6]">
                  {resolvedName}
                </div>
                <div
                  title={resolvedPath}
                  className="mt-0.5 truncate font-mono text-[11px] text-[#847f75]"
                >
                  {displayRelPath}
                </div>
              </div>
            </div>

            {/* Decorative waveform bars */}
            <div className="my-5 flex h-12 items-end justify-between gap-1 px-1">
              {[28, 52, 74, 42, 86, 65, 92, 48, 70, 58, 90, 38, 66, 80, 50, 74, 44, 62, 84, 36, 54, 72, 46, 30].map(
                (h, i) => (
                  <span
                    key={i}
                    style={{ height: `${h}%` }}
                    className="w-1.5 rounded-full bg-gradient-to-t from-[#4ea88a]/40 to-[#d4a853]/80"
                  />
                )
              )}
            </div>

            <audio
              key={resolvedPath}
              src={buildFileStreamUrl(resolvedPath)}
              controls
              className="w-full"
            />
          </div>
        ) : resolvedKind === 'markdown' && !mdRawMode && previewData?.content ? (
          <div className="studio-markdown rounded-xl border border-white/[0.07] bg-[#14171e] p-5">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{previewData.content}</ReactMarkdown>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#11141b]">
            <pre className="overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-[#ded8cc]">
              {formattedText || '（空文件或暂不支持二进制文本预览）'}
            </pre>
            {previewData?.truncated && (
              <div className="border-t border-white/[0.07] bg-[#181c25] px-4 py-2 text-[11px] text-[#d4a853]">
                内容较长，仅展示前段预览。
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
