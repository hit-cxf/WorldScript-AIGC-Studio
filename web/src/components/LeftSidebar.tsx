import React, { useState } from 'react';
import {
  Check,
  Film,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectSummary, StudioSettings } from '../types/api';
import { formatRelativeTime } from '../utils/format';
import { BrandLogo, SloganLockup } from './BrandLogo';

interface LeftSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  projects: ProjectSummary[];
  activeProjectId: string | null;
  onSelectHome: () => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onOpenSettings: () => void;
  onRenameProject: (projectId: string, newTitle: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  settings: StudioSettings;
  backendOnline: boolean;
  isStreaming?: boolean;
}

const PIPELINE_LABEL: Record<string, string> = {
  'papercraft-remix': '立体书混剪',
  'chat-mv': '对话体 MV',
  'vox-archive': '档案风解说',
};

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  collapsed,
  onToggleCollapse,
  projects,
  activeProjectId,
  onSelectHome,
  onSelectProject,
  onOpenNewProject,
  onOpenSettings,
  onRenameProject,
  onDeleteProject,
  settings,
  backendOnline,
  isStreaming = false,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const startRename = (proj: ProjectSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(null);
    setEditingId(proj.id);
    setEditTitle(proj.title);
  };

  const commitRename = async (projectId: string) => {
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    try {
      await onRenameProject(projectId, trimmed);
    } finally {
      setEditingId(null);
    }
  };

  const statusIndicator = (status: ProjectSummary['status']) => {
    switch (status) {
      case 'running':
        return (
          <span
            title="运行中"
            className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#e04f3e] animate-pulse-dot shadow-[0_0_8px_rgba(224,79,62,0.85)]"
          />
        );
      case 'done':
        return (
          <span
            title="已完成"
            className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#4ea88a]"
          />
        );
      case 'error':
        return (
          <span
            title="异常"
            className="inline-block h-2 w-2 shrink-0 rounded-full bg-rose-500"
          />
        );
      default:
        return (
          <span
            title="待命"
            className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#5f5b54]"
          />
        );
    }
  };

  return (
    <aside
      className={`relative flex h-full shrink-0 flex-col border-r border-white/[0.07] bg-[#13161c] transition-[width] duration-200 ease-out select-none ${
        collapsed ? 'w-[66px]' : 'w-[268px]'
      }`}
    >
      {/* Top Brand Header */}
      <div
        className={`flex items-center border-b border-white/[0.06] px-3 py-3.5 ${
          collapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        <button
          type="button"
          onClick={onSelectHome}
          title={
            collapsed
              ? 'WorldScript · 我思 — 江山如话'
              : '返回 WorldScript · 我思 主页 — 江山如话'
          }
          className={`group flex min-w-0 items-center gap-2.5 text-left focus:outline-none ${
            collapsed ? '' : 'flex-1'
          }`}
        >
          <BrandLogo
            size={36}
            active={isStreaming}
            title="WorldScript · 我思 — 江山如话"
            className="shrink-0"
          />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[14.5px] font-semibold tracking-tight text-[#f5f0e6]">
                  WorldScript
                </span>
                <span className="shrink-0 rounded border border-[#d4a853]/25 bg-[#d4a853]/15 px-1.5 py-0.5 font-serif text-[10px] font-medium tracking-wider text-[#e6c173]">
                  我思
                </span>
              </div>
              <SloganLockup variant="compact" className="mt-0.5 block" />
            </div>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="收起左侧边栏"
            className="rounded-lg p-1.5 text-[#8c877d] transition-colors hover:bg-white/[0.06] hover:text-[#ebe6dc]"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Expand button when collapsed */}
      {collapsed && (
        <div className="flex justify-center pt-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="展开左侧边栏"
            className="rounded-lg p-2 text-[#8c877d] transition-colors hover:bg-white/[0.06] hover:text-[#ebe6dc]"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Primary Action: New Project + Home */}
      <div className={`flex flex-col gap-1.5 px-2.5 pt-3 pb-2 ${collapsed ? 'items-center' : ''}`}>
        <button
          type="button"
          onClick={onOpenNewProject}
          title="新建项目"
          className={`group flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#e04f3e] to-[#c93e30] text-[13px] font-medium text-white shadow-[0_6px_18px_-8px_rgba(224,79,62,0.85)] transition-all hover:brightness-110 active:scale-[0.98] ${
            collapsed ? 'h-10 w-10 p-0' : 'h-10 w-full px-3.5'
          }`}
        >
          <Plus className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:rotate-90" />
          {!collapsed && <span>新建项目</span>}
        </button>

        <button
          type="button"
          onClick={onSelectHome}
          title="作品主页"
          className={`flex items-center gap-2.5 rounded-lg text-[13px] transition-colors ${
            collapsed ? 'h-9 w-10 justify-center p-0' : 'h-9 w-full px-3'
          } ${
            activeProjectId === null
              ? 'bg-white/[0.08] text-[#f5f0e6] font-medium'
              : 'text-[#a19b91] hover:bg-white/[0.04] hover:text-[#ebe6dc]'
          }`}
        >
          <Home className="h-4 w-4 shrink-0 text-[#d4a853]" />
          {!collapsed && <span>作品主页 · 管线展厅</span>}
        </button>
      </div>

      {/* Section label */}
      {!collapsed && (
        <div className="flex items-center justify-between px-4 pt-3 pb-1.5">
          <span className="text-[11px] font-medium tracking-wider text-[#747067] uppercase">
            项目列表 ({projects.length})
          </span>
          <span
            title={backendOnline ? '后端服务已连接' : '后端服务离线（展示模式）'}
            className="flex items-center gap-1 text-[10px] text-[#78736a]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                backendOnline ? 'bg-[#4ea88a]' : 'bg-[#d4a853]'
              }`}
            />
            {backendOnline ? '在线' : '预览'}
          </span>
        </div>
      )}

      {/* Project List */}
      <div className="flex-1 overflow-y-auto px-2 py-1">
        {projects.length === 0 ? (
          !collapsed && (
            <div className="mx-1.5 mt-2 rounded-xl border border-dashed border-white/[0.08] bg-white/[0.015] px-3.5 py-5 text-center">
              <Film className="mx-auto mb-2 h-5 w-5 text-[#666159]" />
              <p className="text-[12px] text-[#8d887e]">还没有历史创作项目</p>
              <p className="mt-1 text-[11px] text-[#666159]">
                点击上方「新建项目」或从主页 Demo 同款管线开启创作
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-1">
            {projects.map((proj) => {
              const isActive = proj.id === activeProjectId;
              const isEditing = editingId === proj.id;
              const isConfirmDelete = confirmDeleteId === proj.id;
              const pipelineLabel =
                proj.pipelineName || PIPELINE_LABEL[proj.pipelineId] || proj.pipelineId;

              if (collapsed) {
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onSelectProject(proj.id)}
                    title={`${proj.title} (${pipelineLabel})`}
                    className={`relative mx-auto flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                      isActive
                        ? 'bg-[#e04f3e]/18 text-[#f7f2e8] ring-1 ring-[#e04f3e]/45'
                        : 'text-[#9d978c] hover:bg-white/[0.05] hover:text-[#ebe6dc]'
                    }`}
                  >
                    <span className="text-[13px] font-semibold">
                      {proj.title.slice(0, 1) || '项'}
                    </span>
                    <span className="absolute right-1.5 bottom-1.5">
                      {statusIndicator(proj.status)}
                    </span>
                  </button>
                );
              }

              return (
                <div
                  key={proj.id}
                  onClick={() => !isEditing && onSelectProject(proj.id)}
                  className={`group relative cursor-pointer rounded-xl px-3 py-2.5 transition-all ${
                    isActive
                      ? 'bg-white/[0.08] ring-1 ring-white/[0.11] shadow-sm'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-full bg-[#e04f3e]" />
                  )}

                  {isEditing ? (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        autoFocus
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename(proj.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="w-full rounded-md border border-[#d4a853]/50 bg-[#0f1115] px-2 py-1 text-[12.5px] text-[#f5f0e6] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void commitRename(proj.id)}
                        className="rounded p-1 text-[#4ea88a] hover:bg-white/[0.06]"
                        title="保存"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded p-1 text-[#8d887e] hover:bg-white/[0.06]"
                        title="取消"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        {statusIndicator(proj.status)}
                        <span
                          className={`flex-1 truncate text-[13px] ${
                            isActive ? 'font-medium text-[#f7f2e8]' : 'text-[#d8d2c7]'
                          }`}
                        >
                          {proj.title}
                        </span>

                        {/* Hover Actions */}
                        {isConfirmDelete ? (
                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                void onDeleteProject(proj.id);
                              }}
                              className="rounded bg-[#e04f3e] px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-[#ea6151]"
                            >
                              删除
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-[#c9c3b8]"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <div className="hidden items-center gap-0.5 group-hover:flex">
                            <button
                              type="button"
                              onClick={(e) => startRename(proj, e)}
                              title="重命名"
                              className="rounded p-1 text-[#8d887e] hover:bg-white/[0.08] hover:text-[#f5f0e6]"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(proj.id);
                              }}
                              title="删除项目"
                              className="rounded p-1 text-[#8d887e] hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 pl-4">
                        <span className="inline-flex items-center rounded-md border border-[#d4a853]/20 bg-[#d4a853]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#dfb868]">
                          {pipelineLabel}
                        </span>
                        <span className="text-[10.5px] text-[#757068]">
                          {formatRelativeTime(proj.updatedAt)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Settings Trigger */}
      <div className="border-t border-white/[0.06] p-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          title="模型与系统设置"
          className={`flex items-center rounded-xl border border-white/[0.06] bg-white/[0.025] transition-colors hover:border-[#d4a853]/30 hover:bg-white/[0.05] ${
            collapsed
              ? 'mx-auto h-10 w-10 justify-center p-0'
              : 'w-full justify-between px-3 py-2.5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Settings className="h-4 w-4 shrink-0 text-[#a59f94]" />
            {!collapsed && (
              <div className="min-w-0 text-left">
                <div className="text-[12.5px] font-medium text-[#ebe6dc]">设置</div>
                <div className="truncate font-mono text-[10.5px] text-[#8d887e]">
                  {settings.model || '未配置模型'}
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                settings.apiKeyConfigured || Boolean(settings.apiKey)
                  ? 'bg-[#4ea88a]'
                  : 'bg-[#d4a853]'
              }`}
              title={
                settings.apiKeyConfigured || Boolean(settings.apiKey)
                  ? 'API Key 已配置'
                  : '点击配置 API Key'
              }
            />
          )}
        </button>
      </div>
    </aside>
  );
};
