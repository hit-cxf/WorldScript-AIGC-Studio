import type { Response } from 'express';
import { Agent } from '@earendil-works/pi-agent-core';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import type {
  ChatMessage,
  FileChipRef,
  GeneratedVideo,
  ProjectStats,
  ProviderId,
  StudioSseEvent,
  StudioSseEventType,
  StudioThinkingLevel,
  ToolCallRecord,
  VideoAnnotation,
} from '../types/contract.js';
import { getUsdCnyRate } from '../config/paths.js';
import { loadRawSettings } from '../config/settings.js';
import { loadPipeline } from '../pipelines/registry.js';
import {
  appendOrUpdateChatMessage,
  generateId,
  readAgentTranscript,
  readAnnotations,
  readProjectMeta,
  updateProjectMeta,
  writeAgentTranscript,
} from '../store/project-store.js';
import {
  readMediaManifest,
  scanGeneratedVideos,
  scanWorkspaceFiles,
} from '../utils/media-scanner.js';
import { pruneStaleMediaAndLogs } from './context-prune.js';
import { buildModelRuntime } from './model-factory.js';
import {
  buildAnnotationsContextBlock,
  buildProjectContextBlock,
  buildStaticSystemPrompt,
} from './prompt-builder.js';
import { createStudioTools } from './tools/index.js';
import type { ToolResultDetails, ToolRuntimeContext } from './tools/types.js';

export type SessionEventListener = (event: StudioSseEvent) => void;

export interface StartTurnOptions {
  message: string;
  annotationIds?: string[];
  modelOverride?: string;
  providerOverride?: ProviderId;
  thinkingLevelOverride?: StudioThinkingLevel;
}

export class SessionError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'SessionError';
    this.status = status;
    this.code = code;
  }
}

export class ProjectSession {
  readonly projectId: string;
  private sseClients = new Set<Response>();
  private listeners = new Set<SessionEventListener>();
  private activeAgent: Agent | null = null;
  private childAborts = new Set<() => void>();
  private running = false;
  private aborted = false;
  private knownVideoFingerprints = new Map<string, string>();
  private activeRunPromise: Promise<void> | null = null;

  constructor(projectId: string) {
    this.projectId = projectId;
  }

  isRunning(): boolean {
    return this.running;
  }

  subscribe(listener: SessionEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  attachSseClient(res: Response): () => void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    this.sseClients.add(res);

    const pingTimer = setInterval(() => {
      if (res.writableEnded) {
        clearInterval(pingTimer);
        return;
      }
      try {
        res.write(`event: ping\ndata: ${JSON.stringify({ ts: new Date().toISOString() })}\n\n`);
      } catch {
        clearInterval(pingTimer);
      }
    }, 15_000);

    const cleanup = () => {
      clearInterval(pingTimer);
      this.sseClients.delete(res);
    };

    res.on('close', cleanup);
    res.on('error', cleanup);
    return cleanup;
  }

  emit(type: StudioSseEventType, payload: Record<string, unknown>): void {
    const evt: StudioSseEvent = { type, payload };
    for (const listener of this.listeners) {
      try {
        listener(evt);
      } catch {
        // isolate listener errors
      }
    }

    const serialized = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(this.sseClients)) {
      if (res.writableEnded) {
        this.sseClients.delete(res);
        continue;
      }
      try {
        res.write(serialized);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  abort(): void {
    if (!this.running) return;
    this.aborted = true;
    for (const fn of Array.from(this.childAborts)) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    try {
      this.activeAgent?.abort();
    } catch {
      // ignore
    }
  }

  async waitForCompletion(): Promise<void> {
    if (this.activeRunPromise) {
      await this.activeRunPromise;
    }
  }

  async startTurn(opts: StartTurnOptions): Promise<{
    runId: string;
    messageId: string;
    userMessageId: string;
    completion: Promise<void>;
  }> {
    if (this.running) {
      throw new SessionError('该项目当前正在执行生成任务，请等待完成或点击中止', 409, 'RUN_ALREADY_ACTIVE');
    }

    const meta = readProjectMeta(this.projectId);
    if (!meta) {
      throw new SessionError(`项目不存在: ${this.projectId}`, 404, 'NOT_FOUND');
    }

    const runtime = buildModelRuntime({
      provider: opts.providerOverride,
      modelId: opts.modelOverride,
      thinkingLevel: opts.thinkingLevelOverride,
    });

    if (!runtime.apiKey) {
      throw new SessionError(
        `未配置 ${runtime.providerId} 的 API Key，请在“设置”中填写或配置环境变量`,
        400,
        'API_KEY_MISSING'
      );
    }

    const runId = generateId('run');
    const userMessageId = generateId('msg');
    const assistantMessageId = generateId('msg');
    const nowIso = new Date().toISOString();

    const attachedIds = opts.annotationIds?.filter(Boolean) ?? [];
    const allAnnotations = attachedIds.length > 0 ? readAnnotations(this.projectId) : [];
    const resolvedAnnotations: VideoAnnotation[] =
      attachedIds.length > 0 ? allAnnotations.filter((a) => attachedIds.includes(a.id)) : [];

    // Persist user message immediately
    const userMsg: ChatMessage = {
      id: userMessageId,
      role: 'user',
      content: opts.message,
      attachedAnnotationIds: attachedIds.length > 0 ? attachedIds : undefined,
      timestamp: nowIso,
    };
    appendOrUpdateChatMessage(this.projectId, userMsg);

    // Seed known videos before run so we detect newly created / modified output MP4s
    const existingVideos = await scanGeneratedVideos(meta.workspaceDir);
    this.knownVideoFingerprints.clear();
    for (const v of existingVideos) {
      this.knownVideoFingerprints.set(v.path, `${v.sizeBytes}:${v.createdAt}`);
    }

    const savedTranscript = readAgentTranscript(this.projectId);
    const pipeline = loadPipeline(meta.pipelineId);
    const storedSettings = loadRawSettings();
    const systemPrompt = buildStaticSystemPrompt(pipeline);

    const promptSegments: string[] = [];
    if (savedTranscript.length === 0) {
      promptSegments.push(
        buildProjectContextBlock({
          projectId: meta.id,
          title: meta.title,
          workspaceDir: meta.workspaceDir,
          pipelineId: meta.pipelineId,
          pipelineDir: pipeline?.pipelineDir,
          aspectRatio: meta.aspectRatio,
          stylePreset: meta.stylePreset,
          renderQuality: storedSettings.renderQuality,
        })
      );
    }
    promptSegments.push(opts.message);
    if (resolvedAnnotations.length > 0) {
      promptSegments.push(buildAnnotationsContextBlock(resolvedAnnotations));
    }
    const finalPromptText = promptSegments.join('\n\n');

    this.running = true;
    this.aborted = false;
    updateProjectMeta(this.projectId, { status: 'running' });

    const fxRate = getUsdCnyRate();
    const stats: ProjectStats = { ...meta.stats };
    const runStartMs = Date.now();
    const baseElapsedSec = stats.elapsedSec || 0;

    const assistantMsg: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      thinking: '',
      toolCalls: [],
      fileRefs: [],
      timestamp: new Date().toISOString(),
      isStreaming: true,
    };
    const fileRefMap = new Map<string, FileChipRef>();
    const toolCallMap = new Map<string, ToolCallRecord>();
    let turnInputTokens = 0;
    let turnOutputTokens = 0;
    let turnCachedTokens = 0;
    let turnReasoningTokens = 0;
    let turnCostUsd = 0;

    const addUsageAndBroadcast = (delta: {
      inputTokens: number;
      outputTokens: number;
      cachedTokens?: number;
      reasoningTokens?: number;
      costUsd: number;
    }) => {
      turnInputTokens += delta.inputTokens;
      turnOutputTokens += delta.outputTokens;
      turnCachedTokens += delta.cachedTokens ?? 0;
      turnReasoningTokens += delta.reasoningTokens ?? 0;
      turnCostUsd += delta.costUsd;

      stats.inputTokens += delta.inputTokens;
      stats.outputTokens += delta.outputTokens;
      stats.cachedTokens = (stats.cachedTokens ?? 0) + (delta.cachedTokens ?? 0);
      stats.reasoningTokens = (stats.reasoningTokens ?? 0) + (delta.reasoningTokens ?? 0);
      stats.totalTokens = stats.inputTokens + stats.outputTokens;
      stats.totalCostUsd = Number((stats.totalCostUsd + delta.costUsd).toFixed(6));
      stats.totalCostCny = Number((stats.totalCostUsd * fxRate).toFixed(4));
      stats.elapsedSec = Math.round(baseElapsedSec + (Date.now() - runStartMs) / 1000);

      const turnUsage = {
        inputTokens: turnInputTokens,
        outputTokens: turnOutputTokens,
        cachedTokens: turnCachedTokens,
        reasoningTokens: turnReasoningTokens,
        costUsd: Number(turnCostUsd.toFixed(6)),
        costCny: Number((turnCostUsd * fxRate).toFixed(4)),
        durationMs: Date.now() - runStartMs,
      };
      assistantMsg.usage = turnUsage;

      // Dual-shape payload: matches both docs/API_CONTRACT.md AND web/src/App.tsx flat readers
      this.emit('usage', {
        messageId: assistantMessageId,
        runId,
        turnUsage,
        stats: { ...stats },
        inputTokens: stats.inputTokens,
        outputTokens: stats.outputTokens,
        totalTokens: stats.totalTokens,
        cachedTokens: stats.cachedTokens,
        reasoningTokens: stats.reasoningTokens,
        totalCostUsd: stats.totalCostUsd,
        totalCostCny: stats.totalCostCny,
        elapsedSec: stats.elapsedSec,
        turnCount: stats.turnCount,
      });
    };

    const emitVideoReady = (video: GeneratedVideo) => {
      this.emit('video_ready', {
        video,
        path: video.path,
        videoPath: video.path,
      });
    };

    const toolCtx: ToolRuntimeContext = {
      projectId: this.projectId,
      projectDir: meta.workspaceDir,
      pipeline,
      activeModel: runtime.model,
      onMediaChanged: async () => {
        const sources = readMediaManifest(meta.workspaceDir);
        this.emit('media_updated', { sources });
      },
      onFilesChanged: async () => {
        const files = scanWorkspaceFiles(meta.workspaceDir);
        this.emit('files_updated', { files });
      },
      onCheckVideos: async () => {
        const videos = await scanGeneratedVideos(meta.workspaceDir);
        for (const v of videos) {
          const fp = `${v.sizeBytes}:${v.createdAt}`;
          if (this.knownVideoFingerprints.get(v.path) !== fp) {
            this.knownVideoFingerprints.set(v.path, fp);
            emitVideoReady(v);
          }
        }
      },
      onAddUsage: addUsageAndBroadcast,
      onSubagentStart: (record) => {
        this.emit('subagent_start', {
          subagent: record,
          subagentId: record.id,
          id: record.id,
          name: record.name,
          role: record.role,
          model: record.model,
          status: record.status,
          startedAt: record.startedAt,
        });
      },
      onSubagentEvent: (subagentId, step) => {
        this.emit('subagent_event', {
          subagentId,
          step,
          stepId: step.id,
          toolCallId: step.toolCallId ?? step.toolCall?.id,
          stepType: step.type,
          content: step.content,
          toolCall: step.toolCall,
          fileRefs: step.fileRefs,
          timestamp: step.timestamp,
        });
      },
      onSubagentEnd: (record) => {
        this.emit('subagent_end', {
          subagentId: record.id,
          id: record.id,
          status: record.status,
          error: record.status === 'error',
          endedAt: record.endedAt,
          durationMs: record.durationMs,
          tokens: record.tokens,
          summary: record.summary,
        });
      },
      registerChildAbort: (fn) => {
        this.childAborts.add(fn);
        return () => {
          this.childAborts.delete(fn);
        };
      },
    };

    const tools = createStudioTools(toolCtx);

    const hasValidSavedLeadingSystem =
      savedTranscript.length > 0 && savedTranscript[0]?.role === 'system';

    const agent = new Agent({
      initialState: {
        systemPrompt,
        model: runtime.model,
        thinkingLevel: runtime.thinkingLevel,
        tools,
        ...(hasValidSavedLeadingSystem ? { messages: savedTranscript } : {}),
      },
      streamFn: (model, context, options) => runtime.models.streamSimple(model, context, options),
      getApiKey: () => runtime.apiKey,
      sessionId: this.projectId,
      thinkingBudgets: { minimal: 256, low: 512, medium: 2048, high: 6144 },
      toolExecution: 'parallel',
      transformContext: pruneStaleMediaAndLogs,
    });

    this.activeAgent = agent;
    let assistantTurnsInRun = 0;

    agent.subscribe((event) => {
      if (event.type === 'message_start' && event.message.role === 'assistant') {
        if (assistantTurnsInRun > 0 && assistantMsg.content.length > 0 && !assistantMsg.content.endsWith('\n\n')) {
          assistantMsg.content += '\n\n';
          this.emit('token', { messageId: assistantMessageId, runId, delta: '\n\n' });
        }
        assistantTurnsInRun++;
      } else if (event.type === 'message_update') {
        const ae = event.assistantMessageEvent;
        if (ae.type === 'text_delta' && ae.delta) {
          assistantMsg.content += ae.delta;
          this.emit('token', {
            messageId: assistantMessageId,
            runId,
            delta: ae.delta,
          });
        } else if (ae.type === 'thinking_delta' && ae.delta) {
          assistantMsg.thinking = (assistantMsg.thinking || '') + ae.delta;
          this.emit('thinking', {
            messageId: assistantMessageId,
            runId,
            delta: ae.delta,
          });
        }
      } else if (event.type === 'tool_execution_start') {
        const startedAt = new Date().toISOString();
        const tc: ToolCallRecord = {
          id: event.toolCallId,
          name: event.toolName,
          status: 'running',
          params: event.args as Record<string, unknown>,
          startedAt,
        };
        toolCallMap.set(event.toolCallId, tc);
        assistantMsg.toolCalls = [...(assistantMsg.toolCalls ?? []), tc];

        this.emit('tool_start', {
          messageId: assistantMessageId,
          runId,
          toolCall: tc,
          id: tc.id,
          toolCallId: tc.id,
          name: tc.name,
          params: tc.params,
          startedAt,
        });
      } else if (event.type === 'tool_execution_end') {
        const endedAt = new Date().toISOString();
        const details = (event.result as { details?: ToolResultDetails } | undefined)?.details;
        const prev = toolCallMap.get(event.toolCallId);
        const fileRefs = details?.fileRefs ?? [];
        for (const ref of fileRefs) {
          fileRefMap.set(ref.path, ref);
        }
        assistantMsg.fileRefs = Array.from(fileRefMap.values());

        const outputSummary =
          details?.summary ||
          extractFirstText(event.result)?.slice(0, 260) ||
          (event.isError ? '工具执行出错' : '执行完成');

        const finished: ToolCallRecord = {
          id: event.toolCallId,
          name: event.toolName,
          status: event.isError ? 'error' : 'done',
          params: prev?.params,
          outputSummary,
          durationMs: event.durationMs,
          startedAt: prev?.startedAt,
          endedAt,
          fileRefs: fileRefs.length > 0 ? fileRefs : undefined,
        };

        toolCallMap.set(event.toolCallId, finished);
        assistantMsg.toolCalls = (assistantMsg.toolCalls ?? []).map((t) =>
          t.id === finished.id ? finished : t
        );

        this.emit('tool_end', {
          messageId: assistantMessageId,
          runId,
          toolCall: finished,
          id: finished.id,
          toolCallId: finished.id,
          name: finished.name,
          status: finished.status,
          error: event.isError,
          outputSummary: finished.outputSummary,
          durationMs: finished.durationMs,
          endedAt,
          fileRefs: finished.fileRefs,
        });
      } else if (event.type === 'message_end' && event.message.role === 'assistant') {
        const am = event.message as AssistantMessage;
        const u = am.usage;
        if (u) {
          addUsageAndBroadcast({
            inputTokens: u.input ?? 0,
            outputTokens: u.output ?? 0,
            cachedTokens: u.cacheRead ?? 0,
            reasoningTokens: u.reasoning ?? 0,
            costUsd: u.cost?.total ?? 0,
          });
        }
      }
    });

    const completion = (async () => {
      try {
        await agent.prompt(finalPromptText);

        stats.turnCount += 1;
        stats.elapsedSec = Math.round(baseElapsedSec + (Date.now() - runStartMs) / 1000);
        stats.totalCostCny = Number((stats.totalCostUsd * fxRate).toFixed(4));

        // Final file & video sync
        await Promise.allSettled([
          toolCtx.onMediaChanged(),
          toolCtx.onFilesChanged(),
          toolCtx.onCheckVideos(),
        ]);

        // Persist resumable transcript
        writeAgentTranscript(this.projectId, agent.state.messages);

        const lastAssistant = [...agent.state.messages]
          .reverse()
          .find((m) => m.role === 'assistant') as AssistantMessage | undefined;

        if (this.aborted || lastAssistant?.stopReason === 'aborted') {
          assistantMsg.isStreaming = false;
          if (assistantMsg.content || (assistantMsg.toolCalls?.length ?? 0) > 0) {
            appendOrUpdateChatMessage(this.projectId, assistantMsg);
          }
          updateProjectMeta(this.projectId, { status: 'idle', stats });
          this.emit('done', {
            runId,
            messageId: assistantMessageId,
            aborted: true,
            status: 'idle',
            stats,
          });
          return;
        }

        if (agent.state.errorMessage || lastAssistant?.stopReason === 'error') {
          const errText =
            agent.state.errorMessage || lastAssistant?.errorMessage || '上游模型调用失败';
          assistantMsg.isStreaming = false;
          assistantMsg.content = assistantMsg.content
            ? `${assistantMsg.content}\n\n> ⚠️ **执行异常**：${errText}`
            : `> ⚠️ **执行异常**：${errText}`;
          appendOrUpdateChatMessage(this.projectId, assistantMsg);
          updateProjectMeta(this.projectId, { status: 'error', stats });
          this.emit('error', {
            runId,
            messageId: assistantMessageId,
            error: errText,
            message: errText,
            code: 'UPSTREAM_ERROR',
          });
          return;
        }

        assistantMsg.isStreaming = false;
        appendOrUpdateChatMessage(this.projectId, assistantMsg);
        updateProjectMeta(this.projectId, { status: 'done', stats });

        this.emit('done', {
          runId,
          messageId: assistantMessageId,
          aborted: false,
          status: 'done',
          stats,
        });
      } catch (err) {
        const errText = err instanceof Error ? err.message : String(err);
        stats.elapsedSec = Math.round(baseElapsedSec + (Date.now() - runStartMs) / 1000);
        assistantMsg.isStreaming = false;
        assistantMsg.content = assistantMsg.content
          ? `${assistantMsg.content}\n\n> ⚠️ **执行异常**：${errText}`
          : `> ⚠️ **执行异常**：${errText}`;
        appendOrUpdateChatMessage(this.projectId, assistantMsg);
        updateProjectMeta(this.projectId, { status: 'error', stats });

        this.emit('error', {
          runId,
          messageId: assistantMessageId,
          error: errText,
          message: errText,
          code: 'UPSTREAM_ERROR',
        });
      } finally {
        this.running = false;
        this.aborted = false;
        this.activeAgent = null;
        this.childAborts.clear();
        this.activeRunPromise = null;
      }
    })();

    this.activeRunPromise = completion;

    return {
      runId,
      messageId: assistantMessageId,
      userMessageId,
      completion,
    };
  }
}

function extractFirstText(result: unknown): string {
  if (!result || typeof result !== 'object') return '';
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text!)
    .join(' ')
    .trim();
}

export class SessionManager {
  private sessions = new Map<string, ProjectSession>();

  getOrCreate(projectId: string): ProjectSession {
    let session = this.sessions.get(projectId);
    if (!session) {
      session = new ProjectSession(projectId);
      this.sessions.set(projectId, session);
    }
    return session;
  }

  get(projectId: string): ProjectSession | undefined {
    return this.sessions.get(projectId);
  }

  abortAndRemove(projectId: string): void {
    const session = this.sessions.get(projectId);
    if (session) {
      session.abort();
      this.sessions.delete(projectId);
    }
  }
}

export const sessionManager = new SessionManager();
