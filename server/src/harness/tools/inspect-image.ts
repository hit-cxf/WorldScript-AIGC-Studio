import path from 'node:path';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import { resolveWorkspaceReadPath } from '../../utils/path-guard.js';
import {
  inspectImageWithVisionHelper,
  readAndPrepareImage,
} from '../vision-client.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const InspectImageSchema = Type.Object({
  path: Type.String({
    description:
      'Path to image file inside the project workspace (relative to workspaceDir or absolute), e.g. media/frames/sec1_grid.jpg or media/qa/contact_sheet.jpg',
  }),
  question: Type.Optional(
    Type.String({
      description:
        'Specific visual inspection focus (e.g. watermark coordinates, subtitle area, doll clipping, text border margin)',
    })
  ),
});

type InspectImageParams = Static<typeof InspectImageSchema>;

export function createInspectImageTool(
  ctx: ToolRuntimeContext
): AgentTool<any, ToolResultDetails> {
  return {
    name: 'inspect_image',
    label: '视觉审片',
    description:
      'Inspect a workspace image (100px coordinate grid frame, 3D papercraft test card/still, silk mount asset, or QA contact sheet). Returns image natively to multimodal models like qwen4-max, or delegates to the configured visionModel for text-only models.',
    parameters: InspectImageSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown, signal) {
      const params = rawParams as InspectImageParams;
      let resolvedPath: string;
      try {
        resolvedPath = resolveWorkspaceReadPath(ctx.projectDir, params.path);
      } catch (err) {
        return {
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
          details: { summary: `无法读取图片: ${params.path}` },
          isError: true,
        };
      }

      const name = path.basename(resolvedPath);
      const fileRef = { path: resolvedPath, name, kind: 'image' as const };
      const nativeVision = ctx.activeModel.input.includes('image');

      if (nativeVision) {
        const prepared = await readAndPrepareImage(resolvedPath);
        const promptHint = params.question
          ? `已加载图片 ${name} (${Math.round(prepared.sizeBytes / 1024)} KB)。检查重点：${params.question}`
          : `已加载图片 ${name} (${Math.round(prepared.sizeBytes / 1024)} KB)，请仔细检查画面细节。`;
        return {
          content: [
            { type: 'text', text: promptHint },
            {
              type: 'image',
              data: prepared.base64,
              mimeType: prepared.mimeType,
            },
          ],
          details: {
            summary: `已加载审片帧 ${name} (${Math.round(prepared.sizeBytes / 1024)} KB)`,
            fileRefs: [fileRef],
          },
        };
      }

      // Text-only primary model fallback -> call configured visionModel helper
      const report = await inspectImageWithVisionHelper({
        filePath: resolvedPath,
        question: params.question || '请详细检查台标水印坐标、字幕、构图与排版问题。',
        signal,
      });

      ctx.onAddUsage({
        inputTokens: report.inputTokens,
        outputTokens: report.outputTokens,
        costUsd: report.costUsd,
      });

      return {
        content: [
          {
            type: 'text',
            text: `[视觉辅助模型 ${report.model} 审片报告 — ${name}]\n${report.text}`,
          },
        ],
        details: {
          summary: `${report.model} 视觉审片完成: ${name}`,
          fileRefs: [fileRef],
        },
      };
    },
  };
}
