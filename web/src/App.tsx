import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from './api/client';
import { ChatArea } from './components/ChatArea';
import { DemoLightboxModal } from './components/DemoLightboxModal';
import { HomePage } from './components/HomePage';
import { LeftSidebar } from './components/LeftSidebar';
import { NewProjectModal } from './components/NewProjectModal';
import { RightSidebar } from './components/RightSidebar';
import { SettingsModal } from './components/SettingsModal';
import {
  DEFAULT_SETTINGS,
  FALLBACK_DEMO_GROUPS,
  FALLBACK_PIPELINES,
} from './data/presets';
import type {
  AnnotationTag,
  AspectRatioOption,
  ChatMessage,
  DemoItem,
  DemoPipelineGroup,
  GeneratedVideo,
  MediaSourceGroup,
  PipelineDefinition,
  ProjectDetail,
  ProjectStats,
  ProjectSummary,
  RightTab,
  StudioSettings,
  StudioSseEvent,
  SubagentRecord,
  SubagentStep,
  ToolCallRecord,
  VideoAnnotation,
  WorkspaceFileItem,
} from './types/api';
import {
  basenameOf,
  getEditorVideoLists,
  inferFileKind,
  isUnplayableMovPath,
  pickDefaultEditorVideo,
} from './utils/format';

function emptyProjectDetail(summary: ProjectSummary): ProjectDetail {
  return {
    ...summary,
    stats: {
      totalCostUsd: summary.stats?.totalCostUsd ?? 0,
      totalCostCny: summary.stats?.totalCostCny ?? 0,
      totalTokens: summary.stats?.totalTokens ?? 0,
      inputTokens: summary.stats?.inputTokens ?? 0,
      outputTokens: summary.stats?.outputTokens ?? 0,
      elapsedSec: summary.stats?.elapsedSec ?? 0,
      turnCount: summary.stats?.turnCount ?? 0,
    },
    messages: [],
    subagents: [],
    media: [],
    files: [],
    videos: [],
    annotations: [],
  };
}

export const App: React.FC = () => {
  // Layout state
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('media');

  // Data state
  const [backendOnline, setBackendOnline] = useState(false);
  const [demosLoading, setDemosLoading] = useState(true);
  const [demoGroups, setDemoGroups] = useState<DemoPipelineGroup[]>(FALLBACK_DEMO_GROUPS);
  const [pipelines, setPipelines] = useState<PipelineDefinition[]>(FALLBACK_PIPELINES);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<ProjectDetail | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);

  // Modals & Interactive State
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectPreset, setNewProjectPreset] = useState<{
    pipelineId?: string;
    prompt?: string;
    title?: string;
  }>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxDemo, setLightboxDemo] = useState<DemoItem | null>(null);

  // Chat composer & Right sidebar selection state
  const [draftMessage, setDraftMessage] = useState('');
  const [attachedAnnotations, setAttachedAnnotations] = useState<VideoAnnotation[]>([]);
  const [previewFilePath, setPreviewFilePath] = useState<string | null>(null);
  const [previewFileName, setPreviewFileName] = useState<string | undefined>(undefined);
  const [editorVideoPath, setEditorVideoPath] = useState<string | null>(null);

  // Keep latest activeProjectId in ref for SSE callbacks
  const activeProjectIdRef = useRef<string | null>(null);
  activeProjectIdRef.current = activeProjectId;
  const pendingInitialPromptRef = useRef<{ projectId: string; prompt: string } | null>(null);

  // Initial bootstrap fetch
  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      setDemosLoading(true);
      const [demosRes, pipelinesRes, settingsRes, projectsRes] = await Promise.allSettled([
        apiClient.getDemos(),
        apiClient.getPipelines(),
        apiClient.getSettings(),
        apiClient.listProjects(),
      ]);

      if (!mounted) return;

      const anySuccess =
        demosRes.status === 'fulfilled' ||
        pipelinesRes.status === 'fulfilled' ||
        settingsRes.status === 'fulfilled' ||
        projectsRes.status === 'fulfilled';
      setBackendOnline(anySuccess);

      if (demosRes.status === 'fulfilled' && demosRes.value.length > 0) {
        // Ensure extensible pipelines showcase row is preserved if backend only returns active pipelines
        const hasExtensible = demosRes.value.some((g) => g.status === 'coming_soon');
        if (hasExtensible) {
          setDemoGroups(demosRes.value);
        } else {
          const fallbackComingSoon = FALLBACK_DEMO_GROUPS.filter((g) => g.status === 'coming_soon');
          setDemoGroups([...demosRes.value, ...fallbackComingSoon]);
        }
      }

      if (pipelinesRes.status === 'fulfilled' && pipelinesRes.value.length > 0) {
        setPipelines(pipelinesRes.value);
      }

      if (settingsRes.status === 'fulfilled') {
        setSettings((prev) => ({ ...prev, ...settingsRes.value }));
      }

      if (projectsRes.status === 'fulfilled') {
        setProjects(projectsRes.value);
      }

      setDemosLoading(false);
    }

    void bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  // Load full project details when activeProjectId changes
  const refreshProject = useCallback(async (projectId: string) => {
    setProjectLoading(true);
    try {
      const detail = await apiClient.getProject(projectId);
      if (activeProjectIdRef.current !== projectId) return;
      setActiveProject(detail);
      const { deliverables, baseScrolls } = getEditorVideoLists(detail.videos, detail.files);
      const allValidVideos = [...deliverables, ...baseScrolls];
      setEditorVideoPath((prev) => {
        if (prev && allValidVideos.some((v) => v.path === prev)) return prev;
        return pickDefaultEditorVideo(deliverables, detail.annotations, baseScrolls)?.path ?? null;
      });
    } catch {
      // Keep local fallback state if backend is offline
    } finally {
      if (activeProjectIdRef.current === projectId) {
        setProjectLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!activeProjectId) {
      setActiveProject(null);
      return;
    }
    setDraftMessage('');
    setAttachedAnnotations([]);
    setPreviewFilePath(null);
    setPreviewFileName(undefined);
    setEditorVideoPath(null);

    if (backendOnline) {
      void refreshProject(activeProjectId);
    }
  }, [activeProjectId, backendOnline, refreshProject]);

  // Apply incoming SSE event to activeProject state (aligned with docs/API_CONTRACT.md Section 6.3)
  const handleSseEvent = useCallback((projectId: string, event: StudioSseEvent) => {
    const p = event.payload;

    if (event.type === 'media_updated') {
      if (Array.isArray(p.sources)) {
        const sources = p.sources as MediaSourceGroup[];
        setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, media: sources } : prev));
      } else {
        void apiClient.getMedia(projectId).then((media) => {
          setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, media } : prev));
        }).catch(() => {});
      }
      return;
    }

    if (event.type === 'files_updated') {
      if (Array.isArray(p.files)) {
        const files = p.files as WorkspaceFileItem[];
        setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, files } : prev));
      } else {
        void apiClient.getFiles(projectId).then((files) => {
          setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, files } : prev));
        }).catch(() => {});
      }
      return;
    }

    if (event.type === 'video_ready') {
      const incomingVideo = p.video as GeneratedVideo | undefined;
      if (incomingVideo && incomingVideo.path) {
        setActiveProject((prev) => {
          if (!prev || prev.id !== projectId) return prev;
          const exists = prev.videos.some((v) => v.path === incomingVideo.path);
          return {
            ...prev,
            videos: exists
              ? prev.videos.map((v) => (v.path === incomingVideo.path ? incomingVideo : v))
              : [...prev.videos, incomingVideo],
          };
        });
        setEditorVideoPath(incomingVideo.path);
      } else {
        void refreshProject(projectId);
        const readyPath =
          typeof p.path === 'string'
            ? p.path
            : typeof p.videoPath === 'string'
              ? p.videoPath
              : null;
        if (readyPath) setEditorVideoPath(readyPath);
      }
      return;
    }

    setActiveProject((prev) => {
      if (!prev || prev.id !== projectId) return prev;

      const ensureStreamingAssistant = (msgs: ChatMessage[]): ChatMessage[] => {
        const targetMsgId = typeof p.messageId === 'string' ? p.messageId : undefined;
        const last = msgs[msgs.length - 1];
        if (last && last.role === 'assistant' && last.isStreaming) {
          return msgs;
        }
        if (targetMsgId) {
          const existingIdx = msgs.findIndex((m) => m.id === targetMsgId);
          if (existingIdx >= 0) return msgs;
        }
        return [
          ...msgs,
          {
            id: targetMsgId || `ast-${Date.now()}`,
            role: 'assistant',
            content: '',
            thinking: '',
            toolCalls: [],
            fileRefs: [],
            timestamp: new Date().toISOString(),
            isStreaming: true,
          },
        ];
      };

      switch (event.type) {
        case 'token': {
          const delta = (p.delta as string) ?? (p.text as string) ?? (p.token as string) ?? '';
          const msgs = ensureStreamingAssistant(prev.messages);
          const idx = msgs.length - 1;
          const updated = { ...msgs[idx], content: msgs[idx].content + delta };
          return { ...prev, status: 'running', messages: [...msgs.slice(0, idx), updated] };
        }

        case 'thinking': {
          const delta = (p.delta as string) ?? (p.text as string) ?? (p.thinking as string) ?? '';
          const msgs = ensureStreamingAssistant(prev.messages);
          const idx = msgs.length - 1;
          const updated = { ...msgs[idx], thinking: (msgs[idx].thinking || '') + delta };
          return { ...prev, status: 'running', messages: [...msgs.slice(0, idx), updated] };
        }

        case 'tool_start': {
          const msgs = ensureStreamingAssistant(prev.messages);
          const idx = msgs.length - 1;
          const rawTc = (p.toolCall as Partial<ToolCallRecord> | undefined) ?? undefined;
          const tool: ToolCallRecord = {
            id: rawTc?.id || (p.toolCallId as string) || (p.id as string) || `tc-${Date.now()}`,
            name: rawTc?.name || (p.name as string) || (p.tool as string) || 'tool',
            status: 'running',
            params:
              rawTc?.params ??
              (p.params as Record<string, unknown>) ??
              (p.args as Record<string, unknown>),
            startedAt: rawTc?.startedAt || new Date().toISOString(),
          };
          const existingTools = msgs[idx].toolCalls ?? [];
          const updated = { ...msgs[idx], toolCalls: [...existingTools, tool] };
          return { ...prev, status: 'running', messages: [...msgs.slice(0, idx), updated] };
        }

        case 'tool_end': {
          const msgs = ensureStreamingAssistant(prev.messages);
          const idx = msgs.length - 1;
          const rawTc = (p.toolCall as Partial<ToolCallRecord> | undefined) ?? undefined;
          const targetId = rawTc?.id || (p.toolCallId as string) || (p.id as string);
          const targetName = rawTc?.name || (p.name as string) || (p.tool as string);
          const existingTools = msgs[idx].toolCalls ?? [];
          let matched = false;
          const tools = existingTools.map((t) => {
            if (
              (targetId && t.id === targetId) ||
              (!targetId && targetName && t.name === targetName && t.status === 'running')
            ) {
              matched = true;
              return {
                ...t,
                status: (rawTc?.status ?? (p.error ? 'error' : 'done')) as ToolCallRecord['status'],
                outputSummary:
                  rawTc?.outputSummary ??
                  (p.outputSummary as string) ??
                  (p.summary as string) ??
                  (typeof p.output === 'string' ? p.output.slice(0, 400) : undefined),
                durationMs:
                  typeof rawTc?.durationMs === 'number'
                    ? rawTc.durationMs
                    : typeof p.durationMs === 'number'
                      ? p.durationMs
                      : t.durationMs,
                endedAt: rawTc?.endedAt || new Date().toISOString(),
                fileRefs: rawTc?.fileRefs ?? t.fileRefs,
              };
            }
            return t;
          });
          if (!matched && rawTc) {
            tools.push({
              id: rawTc.id || `tc-${Date.now()}`,
              name: rawTc.name || 'tool',
              status: (rawTc.status ?? 'done') as ToolCallRecord['status'],
              params: rawTc.params,
              outputSummary: rawTc.outputSummary,
              durationMs: rawTc.durationMs,
              endedAt: rawTc.endedAt,
              fileRefs: rawTc.fileRefs,
            });
          }
          const updated = { ...msgs[idx], toolCalls: tools };
          return { ...prev, messages: [...msgs.slice(0, idx), updated] };
        }

        case 'subagent_start': {
          const rawSub = (p.subagent as Partial<SubagentRecord> | undefined) ?? undefined;
          const newSub: SubagentRecord = {
            id: rawSub?.id || (p.subagentId as string) || (p.id as string) || `sub-${Date.now()}`,
            name: rawSub?.name || (p.name as string) || 'Subagent',
            role: rawSub?.role || (p.role as string) || '专项子智能体',
            status: 'running',
            model: rawSub?.model || (p.model as string) || settings.subagentModel || settings.model,
            startedAt: rawSub?.startedAt || new Date().toISOString(),
            steps: rawSub?.steps ?? [],
          };
          const exists = prev.subagents.some((s) => s.id === newSub.id);
          return {
            ...prev,
            subagents: exists
              ? prev.subagents.map((s) => (s.id === newSub.id ? { ...s, ...newSub } : s))
              : [...prev.subagents, newSub],
          };
        }

        case 'subagent_event': {
          const subId = (p.subagentId as string) || (p.id as string);
          const rawStep = (p.step as Partial<SubagentStep> | undefined) ?? undefined;
          const topStepId = typeof p.stepId === 'string' ? p.stepId : undefined;
          const topToolCallId = typeof p.toolCallId === 'string' ? p.toolCallId : undefined;
          return {
            ...prev,
            subagents: prev.subagents.map((s) => {
              if (s.id !== subId) return s;
              const resolvedStepId = rawStep?.id || topStepId || `st-${Date.now()}-${s.steps.length}`;
              const resolvedToolCallId =
                rawStep?.toolCallId || rawStep?.toolCall?.id || topToolCallId;
              const nextStep: SubagentStep = {
                id: resolvedStepId,
                type:
                  rawStep?.type ||
                  ((p.stepType as 'thought' | 'message' | 'tool' | 'error') || 'message'),
                content: rawStep?.content ?? (p.content as string) ?? (p.text as string),
                toolCallId: resolvedToolCallId,
                toolCall: rawStep?.toolCall,
                fileRefs: rawStep?.fileRefs,
                timestamp: rawStep?.timestamp || new Date().toISOString(),
              };
              const existingIdx = s.steps.findIndex(
                (st) =>
                  (rawStep?.id || topStepId ? st.id === resolvedStepId : false) ||
                  (resolvedToolCallId
                    ? st.type === 'tool' &&
                      (st.toolCallId === resolvedToolCallId ||
                        st.toolCall?.id === resolvedToolCallId)
                    : false)
              );
              if (existingIdx >= 0) {
                const prevStep = s.steps[existingIdx];
                const merged: SubagentStep = {
                  ...prevStep,
                  ...nextStep,
                  content:
                    nextStep.content && !nextStep.content.startsWith('调用工具 ')
                      ? nextStep.content
                      : prevStep.content,
                  toolCallId: resolvedToolCallId ?? prevStep.toolCallId,
                  toolCall: nextStep.toolCall
                    ? {
                        ...prevStep.toolCall,
                        ...nextStep.toolCall,
                        params: nextStep.toolCall.params ?? prevStep.toolCall?.params,
                        startedAt: prevStep.toolCall?.startedAt ?? nextStep.toolCall.startedAt,
                      }
                    : prevStep.toolCall,
                  fileRefs: nextStep.fileRefs ?? prevStep.fileRefs,
                };
                return {
                  ...s,
                  steps: [
                    ...s.steps.slice(0, existingIdx),
                    merged,
                    ...s.steps.slice(existingIdx + 1),
                  ],
                };
              }
              return {
                ...s,
                steps: [...s.steps, nextStep],
              };
            }),
          };
        }

        case 'subagent_end': {
          const subId = (p.subagentId as string) || (p.id as string);
          return {
            ...prev,
            subagents: prev.subagents.map((s) =>
              s.id === subId
                ? {
                    ...s,
                    status: ((p.status as SubagentRecord['status']) ??
                      (p.error ? 'error' : 'done')) as SubagentRecord['status'],
                    summary: (p.summary as string) ?? s.summary,
                    durationMs: typeof p.durationMs === 'number' ? p.durationMs : s.durationMs,
                    tokens: typeof p.tokens === 'number' ? p.tokens : s.tokens,
                    endedAt: (p.endedAt as string) || new Date().toISOString(),
                  }
                : s
            ),
          };
        }

        case 'usage': {
          const incomingStats = p.stats as Partial<ProjectStats> | undefined;
          const turnUsage = p.turnUsage as ChatMessage['usage'] | undefined;
          const targetMsgId = typeof p.messageId === 'string' ? p.messageId : undefined;

          const inputTokens =
            incomingStats?.inputTokens ??
            (typeof p.inputTokens === 'number' ? p.inputTokens : prev.stats.inputTokens);
          const outputTokens =
            incomingStats?.outputTokens ??
            (typeof p.outputTokens === 'number' ? p.outputTokens : prev.stats.outputTokens);
          const totalTokens =
            incomingStats?.totalTokens ??
            (typeof p.totalTokens === 'number' ? p.totalTokens : inputTokens + outputTokens);
          const totalCostUsd =
            incomingStats?.totalCostUsd ??
            (typeof p.totalCostUsd === 'number' ? p.totalCostUsd : prev.stats.totalCostUsd);
          const totalCostCny =
            incomingStats?.totalCostCny ??
            (typeof p.totalCostCny === 'number'
              ? p.totalCostCny
              : typeof p.costCny === 'number'
                ? p.costCny
                : totalCostUsd * 7.2);
          const elapsedSec =
            incomingStats?.elapsedSec ??
            (typeof p.elapsedSec === 'number' ? p.elapsedSec : prev.stats.elapsedSec);
          const turnCount = incomingStats?.turnCount ?? prev.stats.turnCount;

          const nextMsgs =
            turnUsage && targetMsgId
              ? prev.messages.map((m) => (m.id === targetMsgId ? { ...m, usage: turnUsage } : m))
              : prev.messages;

          return {
            ...prev,
            messages: nextMsgs,
            stats: {
              ...prev.stats,
              inputTokens,
              outputTokens,
              totalTokens,
              totalCostUsd,
              totalCostCny,
              elapsedSec,
              turnCount,
            },
          };
        }

        case 'done': {
          const incomingStats = p.stats as Partial<ProjectStats> | undefined;
          const nextStatus =
            (p.status as ProjectDetail['status']) ?? (p.aborted ? 'idle' : 'done');
          const msgs = prev.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m));
          setProjects((list) =>
            list.map((proj) =>
              proj.id === projectId
                ? {
                    ...proj,
                    status: nextStatus,
                    updatedAt: new Date().toISOString(),
                    stats: incomingStats ? { ...proj.stats, ...incomingStats } : proj.stats,
                  }
                : proj
            )
          );
          return {
            ...prev,
            status: nextStatus,
            stats: incomingStats ? { ...prev.stats, ...incomingStats } : prev.stats,
            messages: msgs,
          };
        }

        case 'error': {
          const errMsg = (p.error as string) || (p.message as string) || '执行出错';
          const msgs = prev.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m));
          return {
            ...prev,
            status: 'error',
            messages: [
              ...msgs,
              {
                id: `err-${Date.now()}`,
                role: 'assistant',
                content: `> ⚠️ **执行异常**：${errMsg}`,
                timestamp: new Date().toISOString(),
              },
            ],
          };
        }

        default:
          return prev;
      }
    });
  }, [refreshProject, settings.model, settings.subagentModel]);

  // Subscribe to SSE stream whenever a project is active and backend is online
  useEffect(() => {
    if (!activeProjectId || !backendOnline) return;
    const unsubscribe = apiClient.subscribeProjectEvents(activeProjectId, (evt) => {
      handleSseEvent(activeProjectId, evt);
    });

    // Dispatch queued initial prompt right after subscribing to /events so zero SSE tokens are missed
    const pending = pendingInitialPromptRef.current;
    if (pending && pending.projectId === activeProjectId) {
      pendingInitialPromptRef.current = null;
      window.setTimeout(() => {
        void handleSendMessageForProject(pending.projectId, pending.prompt);
      }, 80);
    }

    return () => {
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId, backendOnline, handleSseEvent]);

  // Actions
  const handleCreateProject = async (input: {
    title: string;
    pipelineId: string;
    aspectRatio: AspectRatioOption;
    stylePreset?: string;
    initialPrompt?: string;
  }) => {
    if (backendOnline) {
      const created = await apiClient.createProject(input);
      const summary: ProjectSummary = {
        id: created.id,
        title: created.title,
        pipelineId: created.pipelineId,
        pipelineName: created.pipelineName,
        aspectRatio: created.aspectRatio,
        stylePreset: created.stylePreset ?? input.stylePreset,
        status: created.status,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
        stats: created.stats,
      };
      if (input.initialPrompt && created.messages.length === 0) {
        pendingInitialPromptRef.current = {
          projectId: created.id,
          prompt: input.initialPrompt,
        };
      }
      setProjects((prev) => [summary, ...prev]);
      setActiveProjectId(created.id);
      setActiveProject(created);
      return;
    }

    // Offline local preview creation so UI remains 100% interactive even without backend
    const now = new Date().toISOString();
    const localSummary: ProjectSummary = {
      id: `local-${Date.now()}`,
      title: input.title,
      pipelineId: input.pipelineId,
      pipelineName: input.pipelineId === 'papercraft-remix' ? '立体书混剪' : input.pipelineId,
      aspectRatio: input.aspectRatio,
      stylePreset: input.stylePreset,
      status: 'idle',
      createdAt: now,
      updatedAt: now,
    };
    const localDetail = emptyProjectDetail(localSummary);
    if (input.initialPrompt) {
      localDetail.messages.push({
        id: `usr-${Date.now()}`,
        role: 'user',
        content: input.initialPrompt,
        timestamp: now,
      });
      localDetail.messages.push({
        id: `ast-${Date.now() + 1}`,
        role: 'assistant',
        content:
          '当前前端处于离线预览模式（未检测到 `http://127.0.0.1:3847` 本地后端服务）。启动后端后，我将自动调用 **qwen4-max** 与立体书混剪管线为您搜片、提纯人声并渲染双画幅成片。',
        timestamp: now,
      });
    }
    setProjects((prev) => [localSummary, ...prev]);
    setActiveProjectId(localSummary.id);
    setActiveProject(localDetail);
  };

  const handleRenameProject = async (projectId: string, newTitle: string) => {
    if (backendOnline) {
      await apiClient.updateProject(projectId, { title: newTitle });
    }
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, title: newTitle } : p))
    );
    setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, title: newTitle } : prev));
  };

  const handleDeleteProject = async (projectId: string) => {
    if (backendOnline) {
      await apiClient.deleteProject(projectId);
    }
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
      setActiveProject(null);
    }
  };

  const handleSaveSettings = async (next: Partial<StudioSettings>): Promise<StudioSettings> => {
    if (backendOnline) {
      const updated = await apiClient.updateSettings(next);
      setSettings((prev) => ({ ...prev, ...updated }));
      return updated;
    }
    const merged: StudioSettings = {
      ...settings,
      ...next,
      apiKeyConfigured: Boolean(next.apiKey || settings.apiKeyConfigured),
    };
    setSettings(merged);
    return merged;
  };

  const handleSendMessageForProject = async (
    projectId: string,
    text: string,
    annotationIds?: string[]
  ) => {
    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text,
      attachedAnnotationIds: annotationIds,
      timestamp: now,
    };

    setActiveProject((prev) =>
      prev && prev.id === projectId
        ? {
            ...prev,
            status: backendOnline ? 'running' : prev.status,
            messages: [...prev.messages, userMsg],
          }
        : prev
    );
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? { ...p, status: backendOnline ? 'running' : p.status, updatedAt: now }
          : p
      )
    );

    if (backendOnline) {
      await apiClient.sendMessage(projectId, { message: text, annotationIds });
    } else {
      setActiveProject((prev) =>
        prev && prev.id === projectId
          ? {
              ...prev,
              messages: [
                ...prev.messages,
                {
                  id: `ast-${Date.now() + 1}`,
                  role: 'assistant',
                  content:
                    '已收到您的指令（当前后端未启动，请先启动本地 `server` 服务以执行实时模型推演与管线渲染）。',
                  timestamp: new Date().toISOString(),
                },
              ],
            }
          : prev
      );
    }
  };

  const handleSendMessage = async (text: string, annotationIds?: string[]) => {
    if (!activeProjectId) return;
    await handleSendMessageForProject(activeProjectId, text, annotationIds);
  };

  const handleAbort = async () => {
    if (!activeProjectId) return;
    if (backendOnline) {
      await apiClient.abortRun(activeProjectId);
    }
    setActiveProject((prev) =>
      prev && prev.id === activeProjectId
        ? {
            ...prev,
            status: 'idle',
            messages: prev.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)),
          }
        : prev
    );
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProjectId ? { ...p, status: 'idle' } : p))
    );
  };

  const handleOpenFile = (path: string, name?: string) => {
    setPreviewFilePath(path);
    setPreviewFileName(name ?? basenameOf(path));
    setRightCollapsed(false);
    setRightTab('preview');
  };

  const handleOpenVideoInEditor = (videoPath: string) => {
    setEditorVideoPath(videoPath);
    setRightCollapsed(false);
    setRightTab('editor');
  };

  const handleCreateAnnotation = async (input: {
    videoPath: string;
    videoName?: string;
    type: 'point' | 'range';
    startSec: number;
    endSec?: number;
    tag: AnnotationTag;
    note: string;
  }) => {
    if (!activeProjectId) return;
    if (backendOnline) {
      const created = await apiClient.createAnnotation(activeProjectId, input);
      setActiveProject((prev) =>
        prev && prev.id === activeProjectId
          ? { ...prev, annotations: [...prev.annotations, created] }
          : prev
      );
      return;
    }

    const localAnn: VideoAnnotation = {
      id: `ann-${Date.now()}`,
      ...input,
      resolved: false,
      createdAt: new Date().toISOString(),
    };
    setActiveProject((prev) =>
      prev && prev.id === activeProjectId
        ? { ...prev, annotations: [...prev.annotations, localAnn] }
        : prev
    );
  };

  const handleUpdateAnnotation = async (
    annotationId: string,
    patch: Partial<Pick<VideoAnnotation, 'note' | 'tag' | 'resolved'>>
  ) => {
    if (!activeProjectId) return;
    if (backendOnline) {
      const updated = await apiClient.updateAnnotation(activeProjectId, annotationId, patch);
      setActiveProject((prev) =>
        prev && prev.id === activeProjectId
          ? {
              ...prev,
              annotations: prev.annotations.map((a) => (a.id === annotationId ? updated : a)),
            }
          : prev
      );
      return;
    }
    setActiveProject((prev) =>
      prev && prev.id === activeProjectId
        ? {
            ...prev,
            annotations: prev.annotations.map((a) =>
              a.id === annotationId ? { ...a, ...patch } : a
            ),
          }
        : prev
    );
  };

  const handleDeleteAnnotation = async (annotationId: string) => {
    if (!activeProjectId) return;
    if (backendOnline) {
      await apiClient.deleteAnnotation(activeProjectId, annotationId);
    }
    setActiveProject((prev) =>
      prev && prev.id === activeProjectId
        ? {
            ...prev,
            annotations: prev.annotations.filter((a) => a.id !== annotationId),
          }
        : prev
    );
  };

  const handleSendAnnotationsToAgent = async (
    annotationsToSend: VideoAnnotation[],
    compiledPrompt: string,
    autoSend: boolean
  ) => {
    if (autoSend && activeProjectId) {
      await handleSendMessageForProject(
        activeProjectId,
        compiledPrompt,
        annotationsToSend.map((a) => a.id)
      );
    } else {
      setAttachedAnnotations(annotationsToSend);
      setDraftMessage(compiledPrompt);
    }
  };

  // Ensure if a preview file is selected and it's a video, editor knows about it too
  const effectiveProject =
    activeProject ??
    (activeProjectId
      ? emptyProjectDetail(
          projects.find((p) => p.id === activeProjectId) ?? {
            id: activeProjectId,
            title: '加载项目中…',
            pipelineId: 'papercraft-remix',
            aspectRatio: 'both',
            status: 'idle',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        )
      : null);

  const isStreaming = Boolean(
    activeProject?.status === 'running' ||
      activeProject?.messages.some((m) => m.isStreaming) ||
      projects.some((p) => p.status === 'running')
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0f1115] text-[#ebe6dc]">
      {/* Left Collapsible Sidebar */}
      <LeftSidebar
        collapsed={leftCollapsed}
        onToggleCollapse={() => setLeftCollapsed((v) => !v)}
        projects={projects}
        activeProjectId={activeProjectId}
        onSelectHome={() => setActiveProjectId(null)}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          if (!backendOnline) {
            const found = projects.find((p) => p.id === id);
            if (found && (!activeProject || activeProject.id !== id)) {
              setActiveProject(emptyProjectDetail(found));
            }
          }
        }}
        onOpenNewProject={() => {
          setNewProjectPreset({ pipelineId: settings.defaultPipeline || 'papercraft-remix' });
          setNewProjectOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        settings={settings}
        backendOnline={backendOnline}
        isStreaming={isStreaming}
      />

      {/* Main Content Area: Home OR Active Project Chat + Right Sidebar */}
      {activeProjectId === null ? (
        <HomePage
          demoGroups={demoGroups}
          loading={demosLoading}
          settings={settings}
          onCreateProject={(preset) => {
            setNewProjectPreset(preset ?? { pipelineId: 'papercraft-remix' });
            setNewProjectOpen(true);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLightbox={(demo) => setLightboxDemo(demo)}
        />
      ) : effectiveProject ? (
        <div className="flex min-w-0 flex-1 overflow-hidden">
          {projectLoading && effectiveProject.messages.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-[13px] text-[#8d887e]">
              正在加载项目会话与工作区…
            </div>
          ) : (
            <ChatArea
              project={effectiveProject}
              modelName={settings.model || 'qwen4-max'}
              draftMessage={draftMessage}
              onDraftMessageChange={setDraftMessage}
              attachedAnnotations={attachedAnnotations}
              onDetachAnnotations={() => setAttachedAnnotations([])}
              onSendMessage={handleSendMessage}
              onAbort={handleAbort}
              onOpenFile={handleOpenFile}
              onOpenVideoInEditor={handleOpenVideoInEditor}
              rightSidebarCollapsed={rightCollapsed}
              onExpandRightSidebar={() => setRightCollapsed(false)}
            />
          )}

          <RightSidebar
            project={effectiveProject}
            collapsed={rightCollapsed}
            onToggleCollapse={() => setRightCollapsed((v) => !v)}
            activeTab={rightTab}
            onTabChange={setRightTab}
            previewFilePath={previewFilePath}
            previewFileName={previewFileName}
            onOpenFile={(path, name) => {
              const kind = inferFileKind(path);
              const norm = path.replace(/\\/g, '/').toLowerCase();
              if (
                kind === 'video' &&
                !editorVideoPath &&
                !isUnplayableMovPath(path) &&
                /(^|\/)output\/[^/]+\.mp4$/i.test(norm)
              ) {
                setEditorVideoPath(path);
              }
              handleOpenFile(path, name);
            }}
            editorVideoPath={editorVideoPath}
            onSelectEditorVideo={setEditorVideoPath}
            onCreateAnnotation={handleCreateAnnotation}
            onUpdateAnnotation={handleUpdateAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onSendAnnotationsToAgent={handleSendAnnotationsToAgent}
          />
        </div>
      ) : null}

      {/* Modals */}
      <NewProjectModal
        open={newProjectOpen}
        pipelines={pipelines}
        defaultPipelineId={newProjectPreset.pipelineId}
        defaultPrompt={newProjectPreset.prompt}
        defaultTitle={newProjectPreset.title}
        defaultAspectRatio={settings.defaultAspectRatio}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateProject}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        backendOnline={backendOnline}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />

      <DemoLightboxModal
        demo={lightboxDemo}
        pipelineComingSoon={
          lightboxDemo
            ? pipelines.find((p) => p.id === lightboxDemo.pipelineId)?.status === 'coming_soon'
            : false
        }
        onClose={() => setLightboxDemo(null)}
        onCreateWithPipeline={(demo) => {
          setNewProjectPreset({
            pipelineId: demo.pipelineId,
            prompt: demo.promptTemplate,
          });
          setNewProjectOpen(true);
        }}
      />
    </div>
  );
};

export default App;
