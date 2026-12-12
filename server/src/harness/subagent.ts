import { Agent, type AgentTool } from '@earendil-works/pi-agent-core';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import type {
  FileChipRef,
  StudioThinkingLevel,
  SubagentRecord,
  SubagentStep,
  ToolCallRecord,
} from '../types/contract.js';
import { loadRawSettings } from '../config/settings.js';
import { generateId, writeSubagent } from '../store/project-store.js';
import { pruneStaleMediaAndLogs } from './context-prune.js';
import { buildModelRuntime } from './model-factory.js';
import { createAnnotationTools } from './tools/annotations-tool.js';
import { createFsTools } from './tools/fs-tools.js';
import { createInspectAudioTool } from './tools/inspect-audio.js';
import { createInspectImageTool } from './tools/inspect-image.js';
import { createRunPipelineTool } from './tools/run-pipeline-tool.js';
import type { ToolResultDetails, ToolRuntimeContext } from './tools/types.js';

export interface SubagentRolePreset {
  name: string;
  role: string;
  useMainModel?: boolean;
  thinkingLevel: StudioThinkingLevel;
  allowedTools: string[];
  systemInstructions: string;
}

export const SUBAGENT_PRESETS: Record<string, SubagentRolePreset> = {
  MediaScout: {
    name: 'MediaScout',
    role: '素材与字幕勘察员',
    thinkingLevel: 'low',
    allowedTools: [
      'run_pipeline_tool',
      'inspect_image',
      'inspect_audio',
      'read_file',
      'list_files',
      'read_annotations',
    ],
    systemInstructions:
      '你是专门负责视频/音频素材检索、字幕时间轴筛选、定向区间下载与坐标网格去台标勘察的子智能体。严禁盲目下载整部超长视频！标准勘察流程：1) 先用 media_scout inspect --subs 查字幕时间戳；2) 若无外挂字幕（transcriptCount 为 0，如央视硬字幕纪录片），用 media_scout scan 配合 inspect_image 肉眼定位准确时间段。严格控制扫描次数：最多 1 次全片粗扫 + 3~4 次重点窗口精扫（总计不超过 5 次 scan）；一旦找到 4 段高感染力朗诵/对白窗口立刻停止扫描并下载，严禁地毯式逐段扫完整个长视频！3) 用 download --section 仅下载 30–60 秒目标片段；4) 对下载好的 .mp4（传 startSec/durationSec）用开放式无诱导提问调用 inspect_audio 确认真实台词存在与大致起止位置（不要在提问中暗示台词内容）；5) 下载后用 grid + inspect_image 抽查片头/中段/片尾网格帧以防中段弹出人物名牌，给出无台标、无重复硬字幕的精确像素 crop/delogo 坐标。汇报要极其精炼结构化，仅返回最终锁定的 URL、时间戳、本地路径、BGM 静音起点与 crop 建议。',
  },
  VisualQA: {
    name: 'VisualQA',
    role: '视觉审片质检员',
    thinkingLevel: 'low',
    allowedTools: ['inspect_image', 'read_file', 'list_files', 'read_annotations', 'run_pipeline_tool'],
    systemInstructions:
      '你是专门负责视觉审片的子智能体。逐张核查 3D 立体书关键帧、装裱图和成片接触表，重点排查：1) 台标/水印/角标残留；2) 底部重复字幕；3) 文字裁边或压印章；4) 纸偶穿模或天空黑边。给出逐项 PASS/FAIL 结论和最小修改坐标建议。',
  },
  AudioQA: {
    name: 'AudioQA',
    role: '音频母带质检员',
    thinkingLevel: 'low',
    allowedTools: ['inspect_audio', 'read_file', 'list_files', 'run_pipeline_tool'],
    systemInstructions:
      '你是专门负责音频与母带质检的子智能体。使用 inspect_audio 试听指定音频段落，核查片头 0 秒起乐无静音、Demucs 人声纯净度、无截字爆音、BGM 闪避与 -16 LUFS 达标情况，返回简洁的逐段听辨结论与修正参数。',
  },
  ScriptDirector: {
    name: 'ScriptDirector',
    role: '脚本与蓝图编剧',
    useMainModel: true,
    thinkingLevel: 'medium',
    allowedTools: ['read_file', 'write_file', 'edit_file', 'list_files', 'read_annotations'],
    systemInstructions:
      '你是专门负责叙事编排与声明式 blueprint.json 编写的子智能体。遵循当前管线的 blueprint.schema.json 与美学预设，写出节奏呼吸感强、结构严谨且无语法错误的蓝图，并返回简洁摘要。',
  },
};

export interface RunSubagentOptions {
  name: string;
  role?: string;
  task: string;
  model?: string;
  allowedTools?: string[];
  parentCtx: ToolRuntimeContext;
  signal?: AbortSignal;
}

export interface RunSubagentResult {
  record: SubagentRecord;
  summary: string;
  fileRefs: FileChipRef[];
}

export async function runSubagent(opts: RunSubagentOptions): Promise<RunSubagentResult> {
  const preset = SUBAGENT_PRESETS[opts.name];
  const stored = loadRawSettings();

  const chosenModelId =
    opts.model?.trim() ||
    (preset?.useMainModel ? stored.model : stored.subagentModel || stored.model);

  const runtime = buildModelRuntime({
    modelId: chosenModelId,
    thinkingLevel: preset?.thinkingLevel ?? 'low',
  });

  if (!runtime.apiKey) {
    throw new Error('未配置模型 API Key，无法启动子智能体');
  }

  const subagentId = generateId('sub');
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  const record: SubagentRecord = {
    id: subagentId,
    name: opts.name.trim() || 'Subagent',
    role: opts.role?.trim() || preset?.role || '专项子智能体',
    status: 'running',
    model: runtime.model.id,
    startedAt,
    steps: [],
  };

  writeSubagent(opts.parentCtx.projectId, record);
  opts.parentCtx.onSubagentStart?.({ ...record, steps: [...record.steps] });

  // Build scoped toolset for subagent (NEVER include spawn_subagent to avoid recursive loops)
  const childToolCtx: ToolRuntimeContext = {
    ...opts.parentCtx,
    activeModel: runtime.model,
  };

  const allChildTools: AgentTool<any, ToolResultDetails>[] = [
    createRunPipelineTool(childToolCtx),
    createInspectImageTool(childToolCtx),
    createInspectAudioTool(childToolCtx),
    ...createFsTools(childToolCtx),
    ...createAnnotationTools(childToolCtx),
  ];

  const allowedNames = new Set(
    opts.allowedTools?.length
      ? opts.allowedTools
      : preset?.allowedTools ?? ['run_pipeline_tool', 'inspect_image', 'inspect_audio', 'read_file', 'list_files']
  );
  const scopedTools = allChildTools.filter((t) => allowedNames.has(t.name));

  const systemPrompt = [
    `# WorldScript AIGC Studio（我思工作室）Subagent: ${record.name} (${record.role})`,
    preset?.systemInstructions ||
      '你是 WorldScript AIGC Studio（我思工作室）的专项子智能体。请高效完成父智能体交办的任务，并在最终回复中给出结构化、精炼、可直接执行的结论摘要。',
    '',
    `工作区目录: ${opts.parentCtx.projectDir}`,
    opts.parentCtx.pipeline
      ? `当前管线: ${opts.parentCtx.pipeline.id} (${opts.parentCtx.pipeline.pipelineDir})`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const childAgent = new Agent({
    initialState: {
      systemPrompt,
      model: runtime.model,
      thinkingLevel: runtime.thinkingLevel,
      tools: scopedTools,
    },
    streamFn: (model, context, options) => runtime.models.streamSimple(model, context, options),
    getApiKey: () => runtime.apiKey,
    thinkingBudgets: { minimal: 256, low: 512, medium: 1536, high: 4096 },
    toolExecution: 'parallel',
    transformContext: pruneStaleMediaAndLogs,
  });

  const collectedFileRefs = new Map<string, FileChipRef>();
  const toolStartMap = new Map<string, ToolCallRecord>();
  let totalTokens = 0;
  let totalCostUsd = 0;
  let finalText = '';

  const pushStep = (step: SubagentStep) => {
    record.steps.push(step);
    writeSubagent(opts.parentCtx.projectId, record);
    opts.parentCtx.onSubagentEvent?.(subagentId, step);
  };

  const updateStepAt = (index: number, step: SubagentStep) => {
    record.steps[index] = step;
    writeSubagent(opts.parentCtx.projectId, record);
    opts.parentCtx.onSubagentEvent?.(subagentId, step);
  };

  childAgent.subscribe((event) => {
    if (event.type === 'tool_execution_start') {
      const startedAt = new Date().toISOString();
      const tc: ToolCallRecord = {
        id: event.toolCallId,
        name: event.toolName,
        status: 'running',
        params: event.args as Record<string, unknown>,
        startedAt,
      };
      toolStartMap.set(event.toolCallId, tc);
      pushStep({
        id: generateId('step'),
        type: 'tool',
        toolCallId: event.toolCallId,
        content: `调用工具 ${event.toolName}`,
        toolCall: tc,
        timestamp: startedAt,
      });
    } else if (event.type === 'tool_execution_end') {
      const details = (event.result as { details?: ToolResultDetails } | undefined)?.details;
      const prev = toolStartMap.get(event.toolCallId);
      const fileRefs = details?.fileRefs ?? [];
      for (const ref of fileRefs) {
        collectedFileRefs.set(ref.path, ref);
      }
      const endedAt = new Date().toISOString();
      const outputSummary =
        details?.summary ||
        extractFirstText(event.result)?.slice(0, 260) ||
        (event.isError ? '工具执行失败' : '工具执行完成');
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
      toolStartMap.set(event.toolCallId, finished);

      const existingIdx = record.steps.findIndex(
        (s) =>
          (s.toolCallId && s.toolCallId === event.toolCallId) ||
          (s.toolCall?.id && s.toolCall.id === event.toolCallId)
      );

      if (existingIdx >= 0) {
        const existing = record.steps[existingIdx];
        updateStepAt(existingIdx, {
          ...existing,
          type: event.isError ? 'error' : 'tool',
          toolCallId: event.toolCallId,
          content: finished.outputSummary,
          toolCall: finished,
          fileRefs: finished.fileRefs,
          timestamp: endedAt,
        });
      } else {
        pushStep({
          id: generateId('step'),
          type: event.isError ? 'error' : 'tool',
          toolCallId: event.toolCallId,
          content: finished.outputSummary,
          toolCall: finished,
          fileRefs: finished.fileRefs,
          timestamp: endedAt,
        });
      }
    } else if (event.type === 'message_end' && event.message.role === 'assistant') {
      const am = event.message as AssistantMessage;
      const u = am.usage;
      if (u) {
        totalTokens += u.totalTokens || u.input + u.output;
        totalCostUsd += u.cost?.total ?? 0;
        opts.parentCtx.onAddUsage({
          inputTokens: u.input ?? 0,
          outputTokens: u.output ?? 0,
          cachedTokens: u.cacheRead ?? 0,
          reasoningTokens: u.reasoning ?? 0,
          costUsd: u.cost?.total ?? 0,
        });
      }

      const thoughtText = am.content
        .filter((b) => b.type === 'thinking')
        .map((b) => b.thinking)
        .join('\n')
        .trim();
      if (thoughtText) {
        pushStep({
          id: generateId('step'),
          type: 'thought',
          content: thoughtText.slice(0, 1200),
          timestamp: new Date().toISOString(),
        });
      }

      const msgText = am.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      if (msgText) {
        finalText = msgText;
        pushStep({
          id: generateId('step'),
          type: 'message',
          content: msgText.slice(0, 2000),
          timestamp: new Date().toISOString(),
        });
      }
    }
  });

  const onParentAbort = () => childAgent.abort();
  opts.signal?.addEventListener('abort', onParentAbort, { once: true });
  const unregisterChild = opts.parentCtx.registerChildAbort?.(() => childAgent.abort());

  let failed = false;
  let errorMsg = '';
  try {
    await childAgent.prompt(opts.task);
    if (childAgent.state.errorMessage) {
      failed = true;
      errorMsg = childAgent.state.errorMessage;
    }
  } catch (err) {
    failed = true;
    errorMsg = err instanceof Error ? err.message : String(err);
    pushStep({
      id: generateId('step'),
      type: 'error',
      content: errorMsg,
      timestamp: new Date().toISOString(),
    });
  } finally {
    opts.signal?.removeEventListener('abort', onParentAbort);
    unregisterChild?.();
  }

  record.status = failed ? 'error' : 'done';
  record.endedAt = new Date().toISOString();
  record.durationMs = Date.now() - startMs;
  record.tokens = totalTokens;
  record.costUsd = Number(totalCostUsd.toFixed(6));

  const compactSummary = failed
    ? `子智能体执行失败: ${errorMsg}`
    : (finalText || '子智能体已完成任务').slice(0, 4000);
  record.summary = compactSummary.slice(0, 360);

  writeSubagent(opts.parentCtx.projectId, record);
  opts.parentCtx.onSubagentEnd?.({ ...record });

  return {
    record,
    summary: compactSummary,
    fileRefs: Array.from(collectedFileRefs.values()),
  };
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
