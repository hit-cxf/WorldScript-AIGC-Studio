import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import type { FileChipRef } from '../../types/contract.js';
import { resolvePipelinePython } from '../../config/settings.js';
import { inferFileKind } from '../../utils/media-scanner.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const RunPipelineToolSchema = Type.Object({
  tool: Type.String({
    description:
      'Tool name registered in active pipeline.json (e.g. media_scout, purify_voices, make_assets, render_3d, synth_foley, compose_film, qa_inspect)',
  }),
  action: Type.Optional(
    Type.String({
      description: 'Optional subcommand action (e.g. for media_scout: search, inspect, scan, download, silence, grid)',
    })
  ),
  flags: Type.Optional(
    Type.Record(
      Type.String(),
      Type.Union([Type.String(), Type.Number(), Type.Boolean()]),
      {
        description:
          'Named CLI flags without leading dashes, e.g. { "query": "苏东坡 纪录片", "limit": 6, "subs": true, "only-clips": "c1" }',
      }
    )
  ),
  args: Type.Optional(
    Type.Array(Type.String(), {
      description: 'Optional raw CLI argument array appended verbatim (e.g. ["--stills", "4,25,65"])',
    })
  ),
  timeoutSec: Type.Optional(
    Type.Number({
      description: 'Execution timeout in seconds (default: 600)',
    })
  ),
});

type RunPipelineParams = Static<typeof RunPipelineToolSchema>;

function toFlagName(key: string): string {
  const stripped = key.replace(/^-+/, '');
  const kebab = stripped.replace(/_/g, '-');
  return `--${kebab}`;
}

function extractFileRefsFromValue(val: unknown, projectDir: string, out: Map<string, FileChipRef>): void {
  if (out.size >= 16) return;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 500 || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return;
    }
    const candidate = path.isAbsolute(trimmed) ? trimmed : path.resolve(projectDir, trimmed);
    if (
      (candidate.startsWith(projectDir + path.sep) || candidate === projectDir) &&
      fs.existsSync(candidate)
    ) {
      try {
        if (fs.statSync(candidate).isFile() && !out.has(candidate)) {
          out.set(candidate, {
            path: candidate,
            name: path.basename(candidate),
            kind: inferFileKind(candidate),
          });
        }
      } catch {
        // ignore stat error
      }
    }
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val) extractFileRefsFromValue(item, projectDir, out);
    return;
  }
  if (val && typeof val === 'object') {
    for (const v of Object.values(val as Record<string, unknown>)) {
      extractFileRefsFromValue(v, projectDir, out);
    }
  }
}

function parseTrailingJson(stdout: string): Record<string, unknown> | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // try last line or trailing JSON object
  }
  const lines = trimmed.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // keep scanning upward
      }
    }
  }
  return null;
}

function summarizeOutput(
  toolName: string,
  action: string | undefined,
  parsed: Record<string, unknown> | null,
  stderrTail: string,
  exitCode: number
): string {
  const prefix = action ? `${toolName}:${action}` : toolName;
  if (exitCode !== 0) {
    const errMsg =
      (typeof parsed?.error === 'string' && parsed.error) ||
      stderrTail.trim().split('\n').slice(-1)[0] ||
      `exit code ${exitCode}`;
    return `${prefix} 执行失败: ${errMsg.slice(0, 180)}`;
  }
  if (!parsed) return `${prefix} 执行完成`;
  if (typeof parsed.summary === 'string' && parsed.summary) return parsed.summary.slice(0, 220);
  if (typeof parsed.message === 'string' && parsed.message) return parsed.message.slice(0, 220);
  if (Array.isArray(parsed.results)) return `${prefix} 找到 ${parsed.results.length} 条候选结果`;
  if (action === 'scan' && typeof parsed.sheetPath === 'string') {
    const cnt = Array.isArray(parsed.timestamps) ? parsed.timestamps.length : 0;
    return `${prefix} 已生成远程扫描接触表 (${cnt} 帧)`;
  }
  if (action === 'grid' && Array.isArray(parsed.frames)) {
    return `${prefix} 已导出 ${parsed.frames.length} 张坐标网格帧`;
  }
  if (Array.isArray(parsed.grids)) return `${prefix} 已导出 ${parsed.grids.length} 张坐标网格帧`;
  if (Array.isArray(parsed.stills)) return `${prefix} 已渲染 ${parsed.stills.length} 张 3D 审片帧`;
  if (Array.isArray(parsed.outputs)) return `${prefix} 已生成 ${parsed.outputs.length} 个成片文件`;
  if (typeof parsed.ok === 'boolean') return `${prefix} ${parsed.ok ? '执行成功' : '返回异常'}`;
  return `${prefix} 执行完成`;
}

function killProcessTree(pid: number): void {
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // already exited
    }
  }
  setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // ignore
      }
    }
  }, 3000).unref();
}

export function createRunPipelineTool(ctx: ToolRuntimeContext): AgentTool<any, ToolResultDetails> {
  const registeredTools = ctx.pipeline?.manifest?.tools ?? [];
  const toolNamesList = registeredTools.map((t) => t.name).join(', ') || 'none';

  return {
    name: 'run_pipeline_tool',
    label: '运行管线工具',
    description: `Execute a deterministic tool registered in the active pipeline (${ctx.pipeline?.id ?? 'unknown'}). Registered tools: ${toolNamesList}. Automatically passes --project <workspaceDir>, streams progress, parses JSON stdout, and syncs Media Library / Files / Videos.`,
    parameters: RunPipelineToolSchema,
    executionMode: 'sequential',
    async execute(_toolCallId, rawParams: unknown, signal, onUpdate) {
      const params = rawParams as RunPipelineParams;
      if (!ctx.pipeline || !ctx.pipeline.manifest) {
        return {
          content: [{ type: 'text', text: '当前项目未加载有效的 pipeline.json 清单。' }],
          details: { summary: '管线未就绪' },
          isError: true,
        };
      }

      const cleanName = params.tool.replace(/\.py$/, '').trim();
      const spec = ctx.pipeline.manifest.tools.find(
        (t) => t.name === cleanName || path.basename(t.script, '.py') === cleanName
      );
      if (!spec) {
        const available = ctx.pipeline.manifest.tools.map((t) => t.name).join(', ');
        return {
          content: [
            {
              type: 'text',
              text: `未找到管线工具 "${params.tool}"。可用工具：${available}`,
            },
          ],
          details: { summary: `未知工具 ${params.tool}` },
          isError: true,
        };
      }

      const scriptPath = path.resolve(ctx.pipeline.pipelineDir, spec.script);
      if (!fs.existsSync(scriptPath)) {
        return {
          content: [{ type: 'text', text: `管线脚本文件不存在: ${scriptPath}` }],
          details: { summary: `脚本缺失: ${spec.script}` },
          isError: true,
        };
      }

      // Resolve Python interpreter from env vars -> settings.json -> pipeline.json runtime -> python3
      const pythonBin = resolvePipelinePython(spec.python, ctx.pipeline.manifest.runtime);
      const playwrightPython = resolvePipelinePython('playwrightPython', ctx.pipeline.manifest.runtime);
      const demucsPython = resolvePipelinePython('demucsPython', ctx.pipeline.manifest.runtime);

      const argv: string[] = [scriptPath];
      if (params.action && params.action.trim()) {
        argv.push(params.action.trim());
      }

      const userArgs = [...(params.args ?? [])];
      const hasProjectArg =
        userArgs.includes('--project') ||
        (params.flags && ('project' in params.flags || '--project' in params.flags));

      if (!hasProjectArg) {
        argv.push('--project', ctx.projectDir);
      }

      if (params.flags) {
        for (const [k, v] of Object.entries(params.flags)) {
          const flag = toFlagName(k);
          if (typeof v === 'boolean') {
            if (v) argv.push(flag);
          } else if (v !== undefined && v !== null) {
            argv.push(flag, String(v));
          }
        }
      }

      argv.push(...userArgs);

      const timeoutMs = Math.max(10_000, Math.min(1_800_000, (params.timeoutSec ?? 600) * 1000));

      return await new Promise((resolve) => {
        const child = spawn(pythonBin, argv, {
          cwd: ctx.projectDir,
          env: {
            ...process.env,
            PYTHONUNBUFFERED: '1',
            WORLDSCRIPT_PROJECT_DIR: ctx.projectDir,
            WORLDSCRIPT_PIPELINE_DIR: ctx.pipeline!.pipelineDir,
            WORLDSCRIPT_PLAYWRIGHT_PYTHON: playwrightPython,
            WORLDSCRIPT_DEMUCS_PYTHON: demucsPython,
          },
          detached: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let stdout = '';
        let stderr = '';
        let settled = false;
        let lastProgressEmit = 0;

        const finish = async (exitCode: number, aborted = false, timedOut = false) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutTimer);
          signal?.removeEventListener('abort', onAbort);

          const parsed = parseTrailingJson(stdout);
          const fileRefMap = new Map<string, FileChipRef>();
          if (parsed) {
            extractFileRefsFromValue(parsed, ctx.projectDir, fileRefMap);
          }
          const fileRefs = Array.from(fileRefMap.values());

          // Always sync Media Library, workspace files, and generated output videos
          await Promise.allSettled([
            ctx.onMediaChanged(),
            ctx.onFilesChanged(),
            ctx.onCheckVideos(),
          ]);

          const isError = aborted || timedOut || exitCode !== 0 || parsed?.ok === false;
          const summary = aborted
            ? `${spec.name} 已被用户中止`
            : timedOut
              ? `${spec.name} 执行超时 (${Math.round(timeoutMs / 1000)}s)`
              : summarizeOutput(spec.name, params.action, parsed, stderr, exitCode);

          let bodyText: string;
          if (parsed) {
            const pretty = JSON.stringify(parsed, null, 2);
            bodyText = pretty.length > 14_000 ? `${pretty.slice(0, 14_000)}\n... [JSON truncated]` : pretty;
          } else {
            const combined = [stdout.trim(), stderr.trim() ? `STDERR:\n${stderr.trim()}` : '']
              .filter(Boolean)
              .join('\n\n');
            bodyText =
              combined.length > 12_000
                ? `${combined.slice(0, 5_000)}\n... [truncated] ...\n${combined.slice(-5_000)}`
                : combined || summary;
          }

          if (isError && stderr.trim() && parsed) {
            bodyText += `\n\nSTDERR (tail):\n${stderr.trim().slice(-1500)}`;
          }

          resolve({
            content: [{ type: 'text', text: bodyText }],
            details: {
              tool: spec.name,
              action: params.action,
              exitCode,
              summary,
              fileRefs,
            },
            isError,
          });
        };

        const onAbort = () => {
          if (child.pid) killProcessTree(child.pid);
          void finish(-1, true, false);
        };

        if (signal?.aborted) {
          onAbort();
          return;
        }
        signal?.addEventListener('abort', onAbort, { once: true });

        const timeoutTimer = setTimeout(() => {
          if (child.pid) killProcessTree(child.pid);
          void finish(-1, false, true);
        }, timeoutMs);

        const emitProgress = (chunk: string) => {
          const now = Date.now();
          if (onUpdate && now - lastProgressEmit >= 800) {
            lastProgressEmit = now;
            const lastLine = chunk
              .trim()
              .split('\n')
              .filter(Boolean)
              .slice(-1)[0];
            if (lastLine) {
              onUpdate({
                content: [{ type: 'text', text: lastLine.slice(0, 400) }],
                details: { tool: spec.name, action: params.action, summary: lastLine.slice(0, 140) },
              });
            }
          }
        };

        child.stdout?.on('data', (buf: Buffer) => {
          const chunk = buf.toString('utf-8');
          stdout += chunk;
          if (stdout.length > 400_000) {
            stdout = stdout.slice(-300_000);
          }
          emitProgress(chunk);
        });

        child.stderr?.on('data', (buf: Buffer) => {
          const chunk = buf.toString('utf-8');
          stderr += chunk;
          if (stderr.length > 200_000) {
            stderr = stderr.slice(-150_000);
          }
          emitProgress(chunk);
        });

        child.on('error', (err) => {
          stderr += `\nSpawn error: ${err.message}`;
          void finish(1, false, false);
        });

        child.on('close', (code) => {
          void finish(code ?? 0, false, false);
        });
      });
    },
  };
}
