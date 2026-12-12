import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import {
  formatTimecode,
  readAnnotations,
  updateAnnotation,
} from '../../store/project-store.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const ReadAnnotationsSchema = Type.Object({
  onlyOpen: Type.Optional(
    Type.Boolean({
      description: 'Return only unresolved annotations (default: true)',
    })
  ),
  videoPath: Type.Optional(
    Type.String({
      description: 'Optional filter by specific video path',
    })
  ),
});

const ResolveAnnotationsSchema = Type.Object({
  annotationIds: Type.Array(Type.String(), {
    description: 'Annotation IDs that have been surgically fixed and verified',
  }),
});

export function createAnnotationTools(
  ctx: ToolRuntimeContext
): AgentTool<any, ToolResultDetails>[] {
  const readAnnotationsTool: AgentTool<any, ToolResultDetails> = {
    name: 'read_annotations',
    label: '读取视频审片批注',
    description:
      'Read user-saved Video Editor timestamp point/range annotations for this project to execute surgical multi-turn edits.',
    parameters: ReadAnnotationsSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown) {
      const params = (rawParams ?? {}) as Static<typeof ReadAnnotationsSchema>;
      const onlyOpen = params.onlyOpen ?? true;
      const all = readAnnotations(ctx.projectId, params.videoPath);
      const list = onlyOpen ? all.filter((a) => !a.resolved) : all;

      if (list.length === 0) {
        return {
          content: [{ type: 'text', text: onlyOpen ? '当前没有未解决的视频审片批注。' : '当前项目暂无视频审片批注。' }],
          details: { summary: '0 条待处理批注' },
        };
      }

      const lines = list.map((a, idx) => {
        const tc =
          a.type === 'range' && typeof a.endSec === 'number'
            ? `[${formatTimecode(a.startSec)}–${formatTimecode(a.endSec)}]`
            : `[${formatTimecode(a.startSec)}]`;
        return `${idx + 1}. id=${a.id} ${tc} 【${a.tag}】 (${a.resolved ? '已解决' : '待修改'}) video=${a.videoName || a.videoPath}\n   批注：${a.note}`;
      });

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        details: { summary: `读取 ${list.length} 条审片批注` },
      };
    },
  };

  const resolveAnnotationsTool: AgentTool<any, ToolResultDetails> = {
    name: 'resolve_annotations',
    label: '标记批注已解决',
    description:
      'Mark specified Video Editor annotations as resolved=true once the surgical edit and QA verification are complete.',
    parameters: ResolveAnnotationsSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown) {
      const params = (rawParams ?? { annotationIds: [] }) as Static<typeof ResolveAnnotationsSchema>;
      const resolvedIds: string[] = [];
      const missingIds: string[] = [];
      for (const id of params.annotationIds) {
        const updated = updateAnnotation(ctx.projectId, id, { resolved: true });
        if (updated) {
          resolvedIds.push(id);
        } else {
          missingIds.push(id);
        }
      }
      const summary = `已标记 ${resolvedIds.length} 条批注为已解决`;
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({ resolvedIds, missingIds }, null, 2),
          },
        ],
        details: { summary },
      };
    },
  };

  return [readAnnotationsTool, resolveAnnotationsTool];
}
