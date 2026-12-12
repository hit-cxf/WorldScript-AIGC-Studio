import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import { runSubagent } from '../subagent.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const SpawnSubagentSchema = Type.Object({
  name: Type.String({
    description:
      'Subagent preset or name: MediaScout (material search/subs/grid), VisualQA (frame/watermark QA), AudioQA (audio audition QA), ScriptDirector (blueprint drafting), or custom name',
  }),
  role: Type.Optional(
    Type.String({
      description: 'Short Chinese/English role label displayed in UI (optional for built-in presets)',
    })
  ),
  task: Type.String({
    description:
      'Clear, self-contained assignment specifying exact goals, target files/queries, and expected compact summary format',
  }),
  model: Type.Optional(
    Type.String({
      description:
        'Optional model override (defaults to settings.subagentModel e.g. qwen4-35b-a3b for MediaScout/VisualQA/AudioQA, or main model for ScriptDirector)',
    })
  ),
  tools: Type.Optional(
    Type.Array(Type.String(), {
      description:
        'Optional allowed tool names subset (e.g. ["run_pipeline_tool", "inspect_image", "read_file"])',
    })
  ),
});

type SpawnSubagentParams = Static<typeof SpawnSubagentSchema>;

export function createSpawnSubagentTool(
  ctx: ToolRuntimeContext
): AgentTool<any, ToolResultDetails> {
  return {
    name: 'spawn_subagent',
    label: '委派子智能体',
    description:
      'Spawn an isolated child Agent (MediaScout / VisualQA / AudioQA / ScriptDirector) to handle heavy media scouting, visual/audio QA, or drafting using a fast low-cost model without polluting main context. Streams live steps to the Web UI Subagents panel and returns a concise summary.',
    parameters: SpawnSubagentSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown, signal) {
      const params = rawParams as SpawnSubagentParams;
      try {
        const result = await runSubagent({
          name: params.name,
          role: params.role,
          task: params.task,
          model: params.model,
          allowedTools: params.tools,
          parentCtx: ctx,
          signal,
        });

        const header = `[子智能体 ${result.record.name} (${result.record.model}) | ${result.record.status} | ${((result.record.durationMs ?? 0) / 1000).toFixed(1)}s | ${result.record.tokens ?? 0} tok]`;
        return {
          content: [{ type: 'text', text: `${header}\n\n${result.summary}` }],
          details: {
            subagentId: result.record.id,
            summary: `${result.record.name} (${result.record.model}): ${(result.record.summary || '').slice(0, 140)}`,
            fileRefs: result.fileRefs.length > 0 ? result.fileRefs : undefined,
          },
          isError: result.record.status === 'error',
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text', text: `启动子智能体失败: ${msg}` }],
          details: { summary: `子智能体 ${params.name} 启动失败` },
          isError: true,
        };
      }
    },
  };
}
