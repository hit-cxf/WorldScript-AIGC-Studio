import { spawn } from 'node:child_process';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import { resolvePipelinePython } from '../../config/settings.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const RunShellSchema = Type.Object({
  command: Type.String({
    description: 'Shell command to execute inside the current project workspace directory (e.g. ffprobe check)',
  }),
  timeoutSec: Type.Optional(
    Type.Number({
      description: 'Timeout in seconds (default: 120, max: 600)',
    })
  ),
});

const MAX_OUTPUT_CHARS = 8_000;

function capOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  const head = text.slice(0, 3_800);
  const tail = text.slice(-3_800);
  return `${head}\n\n... [${text.length - 7_600} chars omitted] ...\n\n${tail}`;
}

export function createRunShellTool(
  ctx: ToolRuntimeContext
): AgentTool<any, ToolResultDetails> {
  return {
    name: 'run_shell',
    label: '执行终端命令',
    description:
      'Controlled project-scoped shell escape hatch (cwd = project workspaceDir). Prefer run_pipeline_tool for all standard pipeline operations; use run_shell only for lightweight checks like ffprobe or file inspection.',
    parameters: RunShellSchema,
    executionMode: 'sequential',
    async execute(_toolCallId, rawParams: unknown, signal, onUpdate) {
      const params = rawParams as Static<typeof RunShellSchema>;
      const timeoutMs = Math.max(5_000, Math.min(600_000, (params.timeoutSec ?? 120) * 1000));

      return await new Promise((resolve) => {
        const playwrightPython = resolvePipelinePython('playwrightPython', ctx.pipeline?.manifest?.runtime);
        const demucsPython = resolvePipelinePython('demucsPython', ctx.pipeline?.manifest?.runtime);
        const child = spawn('/bin/zsh', ['-lc', params.command], {
          cwd: ctx.projectDir,
          env: {
            ...process.env,
            WORLDSCRIPT_PROJECT_DIR: ctx.projectDir,
            ...(ctx.pipeline ? { WORLDSCRIPT_PIPELINE_DIR: ctx.pipeline.pipelineDir } : {}),
            WORLDSCRIPT_PLAYWRIGHT_PYTHON: playwrightPython,
            WORLDSCRIPT_DEMUCS_PYTHON: demucsPython,
          },
          detached: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let combined = '';
        let settled = false;
        let lastEmit = 0;

        const killTree = () => {
          if (!child.pid) return;
          try {
            process.kill(-child.pid, 'SIGTERM');
          } catch {
            try {
              process.kill(child.pid, 'SIGTERM');
            } catch {
              // ignore
            }
          }
          setTimeout(() => {
            if (!child.pid) return;
            try {
              process.kill(-child.pid, 'SIGKILL');
            } catch {
              // ignore
            }
          }, 2500).unref();
        };

        const finish = async (exitCode: number, aborted = false, timedOut = false) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);

          await Promise.allSettled([
            ctx.onMediaChanged(),
            ctx.onFilesChanged(),
            ctx.onCheckVideos(),
          ]);

          const isError = aborted || timedOut || exitCode !== 0;
          const summary = aborted
            ? '终端命令已中止'
            : timedOut
              ? `终端命令超时 (${Math.round(timeoutMs / 1000)}s)`
              : `命令退出码 ${exitCode}`;

          resolve({
            content: [
              {
                type: 'text',
                text: capOutput(combined.trim() || summary),
              },
            ],
            details: { exitCode, summary },
            isError,
          });
        };

        const onAbort = () => {
          killTree();
          void finish(-1, true, false);
        };
        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener('abort', onAbort, { once: true });

        const timer = setTimeout(() => {
          killTree();
          void finish(-1, false, true);
        }, timeoutMs);

        const handleData = (buf: Buffer) => {
          const chunk = buf.toString('utf-8');
          combined += chunk;
          if (combined.length > 200_000) {
            combined = combined.slice(-150_000);
          }
          const now = Date.now();
          if (onUpdate && now - lastEmit > 800) {
            lastEmit = now;
            const lastLine = chunk.trim().split('\n').slice(-1)[0];
            if (lastLine) {
              onUpdate({
                content: [{ type: 'text', text: lastLine.slice(0, 300) }],
                details: { summary: lastLine.slice(0, 140) },
              });
            }
          }
        };

        child.stdout?.on('data', handleData);
        child.stderr?.on('data', handleData);
        child.on('error', (err) => {
          combined += `\nError: ${err.message}`;
          void finish(1, false, false);
        });
        child.on('close', (code) => {
          void finish(code ?? 0, false, false);
        });
      });
    },
  };
}
