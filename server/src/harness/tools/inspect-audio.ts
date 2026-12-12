import path from 'node:path';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import { inferFileKind } from '../../utils/media-scanner.js';
import { resolveWorkspaceReadPath } from '../../utils/path-guard.js';
import { inspectAudioWithOmni } from '../audio-client.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const InspectAudioSchema = Type.Object({
  path: Type.String({
    description:
      'Path to an audio or video file (.wav, .mp3, or .mp4 — ffmpeg automatically extracts the audio track from .mp4!) inside the project workspace, e.g. media/raw/sec1.mp4, media/qa/audition_01_opening.mp3, or media/styled_clips/c1_voice_pure.wav',
  }),
  question: Type.Optional(
    Type.String({
      description:
        'Specific audio inspection focus (e.g. verify exact spoken quote verbatim text & start/end seconds within the slice to avoid clipped syllables, OR check leading silence, vocal clarity, BGM bleed, clipping, ducking balance)',
    })
  ),
  startSec: Type.Optional(
    Type.Number({
      description: 'Optional start offset in seconds within the file (default: 0)',
    })
  ),
  durationSec: Type.Optional(
    Type.Number({
      description: 'Optional slice duration in seconds (max 30, default: 22)',
    })
  ),
});

type InspectAudioParams = Static<typeof InspectAudioSchema>;

export function createInspectAudioTool(
  ctx: ToolRuntimeContext
): AgentTool<any, ToolResultDetails> {
  return {
    name: 'inspect_audio',
    label: '音频试听质检',
    description:
      'Audition a .wav, .mp3, or .mp4 file (ffmpeg extracts audio cleanly from .mp4) using the dedicated Omni audio model (qwen3.5-omni-plus / qwen3-omni-flash) via streaming input_audio. Ideal both for verifying exact spoken quote start/end seconds (ss/dur) in downloaded clips AND for QA checking leading silence, Demucs vocal cleanliness, clipping, and BGM ducking balance.',
    parameters: InspectAudioSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown, signal) {
      const params = rawParams as InspectAudioParams;
      let resolvedPath: string;
      try {
        resolvedPath = resolveWorkspaceReadPath(ctx.projectDir, params.path);
      } catch (err) {
        return {
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
          details: { summary: `无法读取音频: ${params.path}` },
          isError: true,
        };
      }

      const name = path.basename(resolvedPath);
      const fileRef = { path: resolvedPath, name, kind: inferFileKind(resolvedPath) };

      try {
        const result = await inspectAudioWithOmni({
          filePath: resolvedPath,
          question:
            params.question ||
            '请听辨这段音频：检查是否存在开头静音、人声清晰度、原片杂乐残留、截字/爆音以及 BGM 闪避平衡。',
          startSec: params.startSec,
          durationSec: params.durationSec,
          signal,
        });

        ctx.onAddUsage({
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          costUsd: result.costUsd,
        });

        return {
          content: [
            {
              type: 'text',
              text: `[音频模型 ${result.model} 试听报告 — ${name} (${(result.durationMs / 1000).toFixed(2)}s)]\n${result.text}`,
            },
          ],
          details: {
            summary: `${result.model} 试听完成: ${name}`,
            fileRefs: [fileRef],
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: 'text', text: `音频质检失败: ${msg}` }],
          details: { summary: `音频试听失败: ${name}`, fileRefs: [fileRef] },
          isError: true,
        };
      }
    },
  };
}
