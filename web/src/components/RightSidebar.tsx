import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Eye,
  Film,
  Layers,
  PanelRightClose,
} from 'lucide-react';
import type {
  AnnotationTag,
  ProjectDetail,
  RightTab,
  VideoAnnotation,
} from '../types/api';
import { getEditorVideoLists } from '../utils/format';
import { FilePreviewPanel } from './FilePreviewPanel';
import { MediaLibraryPanel } from './MediaLibraryPanel';
import { SubagentsPanel } from './SubagentsPanel';
import { VideoEditorPanel } from './VideoEditorPanel';

interface RightSidebarProps {
  project: ProjectDetail;
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  previewFilePath: string | null;
  previewFileName?: string;
  onOpenFile: (path: string, name?: string) => void;
  editorVideoPath: string | null;
  onSelectEditorVideo: (path: string) => void;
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

const MIN_WIDTH = 340;
const MAX_WIDTH = 780;

export const RightSidebar: React.FC<RightSidebarProps> = ({
  project,
  collapsed,
  onToggleCollapse,
  activeTab,
  onTabChange,
  previewFilePath,
  previewFileName,
  onOpenFile,
  editorVideoPath,
  onSelectEditorVideo,
  onCreateAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onSendAnnotationsToAgent,
}) => {
  const [width, setWidth] = useState(500);
  const [resizing, setResizing] = useState(false);
  const [selectedSubagentId, setSelectedSubagentId] = useState<string | null>(null);
  const startXRef = useRef(0);
  const startWidthRef = useRef(500);

  // Reset lifted subagent selection ONLY when switching projects (preserved across tab switches!)
  useEffect(() => {
    setSelectedSubagentId(null);
  }, [project.id]);

  useEffect(() => {
    if (!resizing) return;
    const onMove = (e: MouseEvent) => {
      const delta = startXRef.current - e.clientX;
      const next = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, startWidthRef.current + delta));
      setWidth(next);
    };
    const onUp = () => setResizing(false);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizing]);

  const { deliverables: deliverableVideos, baseScrolls: baseScrollVideos } = useMemo(
    () => getEditorVideoLists(project.videos, project.files),
    [project.videos, project.files]
  );

  if (collapsed) return null;

  const totalClips = project.media.reduce((acc, s) => acc + s.clips.length, 0);
  const openAnnotations = project.annotations.filter((a) => !a.resolved).length;

  const tabs: Array<{
    id: RightTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
    badgeTone?: 'vermilion' | 'default';
    badgeTitle?: string;
    pulse?: boolean;
  }> = [
    {
      id: 'subagents',
      label: '子智能体',
      icon: <Bot className="h-3.5 w-3.5" />,
      count: project.subagents.length || undefined,
      pulse: project.subagents.some((s) => s.status === 'running'),
    },
    {
      id: 'media',
      label: '素材库',
      icon: <Layers className="h-3.5 w-3.5" />,
      count: totalClips || project.media.length || undefined,
    },
    {
      id: 'preview',
      label: '文件预览',
      icon: <Eye className="h-3.5 w-3.5" />,
      count: project.files.length || undefined,
    },
    {
      id: 'editor',
      label: '视频编辑器',
      icon: <Film className="h-3.5 w-3.5" />,
      count: openAnnotations > 0 ? openAnnotations : deliverableVideos.length || undefined,
      badgeTone: openAnnotations > 0 ? 'vermilion' : 'default',
      badgeTitle:
        openAnnotations > 0
          ? `${openAnnotations} 条待处理审片批注`
          : deliverableVideos.length > 0
            ? `${deliverableVideos.length} 个成片输出`
            : undefined,
    },
  ];

  return (
    <aside
      style={{ width: `${width}px` }}
      className="relative flex h-full shrink-0 flex-col border-l border-white/[0.08] bg-[#13161c]"
    >
      {/* Left Edge Drag-Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="拖拽调整右侧边栏宽度"
        onMouseDown={(e) => {
          startXRef.current = e.clientX;
          startWidthRef.current = width;
          setResizing(true);
        }}
        className={`absolute top-0 bottom-0 -left-1 z-20 w-2 cursor-col-resize transition-colors ${
          resizing ? 'bg-[#d4a853]/50' : 'hover:bg-[#d4a853]/30'
        }`}
      />

      {/* Tab Header */}
      <div className="flex shrink-0 items-center justify-between gap-1 border-b border-white/[0.07] bg-[#14171e] px-2 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            const badgeClass =
              tab.badgeTone === 'vermilion'
                ? 'bg-[#e04f3e]/25 text-[#ff9f94] ring-1 ring-[#e04f3e]/45'
                : active
                  ? 'bg-[#d4a853]/25 text-[#f0cc82]'
                  : 'bg-white/[0.06] text-[#9b958b]';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                title={tab.badgeTitle}
                className={`relative flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition-all ${
                  active
                    ? 'bg-white/[0.09] text-[#faf6ee] shadow-xs ring-1 ring-white/[0.09]'
                    : 'text-[#8e887e] hover:bg-white/[0.04] hover:text-[#dfd8cc]'
                }`}
              >
                <span className={active ? 'text-[#e04f3e]' : ''}>{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 font-mono text-[9.5px] ${badgeClass}`}
                  >
                    {tab.count}
                  </span>
                )}
                {tab.pulse && (
                  <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#e04f3e] animate-pulse-dot" />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          title="收起右侧边栏"
          className="ml-1 shrink-0 rounded-lg p-1.5 text-[#8c877d] transition-colors hover:bg-white/[0.06] hover:text-[#f5f0e6]"
        >
          <PanelRightClose className="h-4 w-4" />
        </button>
      </div>

      {/* Active Tab Content */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'subagents' && (
          <SubagentsPanel
            subagents={project.subagents}
            selectedId={selectedSubagentId}
            onSelectId={setSelectedSubagentId}
            onOpenFile={(path, name) => {
              onOpenFile(path, name);
            }}
          />
        )}

        {activeTab === 'media' && (
          <MediaLibraryPanel
            key={project.id}
            sources={project.media}
            onOpenFile={(path, name) => {
              onOpenFile(path, name);
            }}
          />
        )}

        {activeTab === 'preview' && (
          <FilePreviewPanel
            key={project.id}
            files={project.files}
            selectedPath={previewFilePath}
            selectedName={previewFileName}
            onSelectFile={(path, name) => onOpenFile(path, name)}
            onSendToVideoEditor={(videoPath) => {
              onSelectEditorVideo(videoPath);
              onTabChange('editor');
            }}
          />
        )}

        {activeTab === 'editor' && (
          <VideoEditorPanel
            key={project.id}
            videos={deliverableVideos}
            previewVideos={baseScrollVideos}
            selectedVideoPath={editorVideoPath}
            onSelectVideoPath={onSelectEditorVideo}
            annotations={project.annotations}
            onCreateAnnotation={onCreateAnnotation}
            onUpdateAnnotation={onUpdateAnnotation}
            onDeleteAnnotation={onDeleteAnnotation}
            onSendAnnotationsToAgent={onSendAnnotationsToAgent}
          />
        )}
      </div>
    </aside>
  );
};
