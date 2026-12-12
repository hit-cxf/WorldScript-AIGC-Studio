import fs from 'node:fs';
import path from 'node:path';
import type { AgentTool } from '@earendil-works/pi-agent-core';
import { Type, type Static } from '@sinclair/typebox';
import { ensureDir, PIPELINES_DIR } from '../../config/paths.js';
import { inferFileKind } from '../../utils/media-scanner.js';
import {
  resolveWorkspaceReadPath,
  resolveWorkspaceWritePath,
} from '../../utils/path-guard.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

const ReadFileSchema = Type.Object({
  path: Type.String({
    description:
      'Relative path inside project workspace (or absolute path inside project workspace / read-only pipelines/ dir)',
  }),
  startLine: Type.Optional(Type.Number({ description: '1-based start line (default: 1)' })),
  endLine: Type.Optional(Type.Number({ description: '1-based end line inclusive (default: startLine + 299)' })),
});

const WriteFileSchema = Type.Object({
  path: Type.String({
    description: 'Relative path inside project workspace (e.g. blueprint.json)',
  }),
  content: Type.String({ description: 'Full UTF-8 text content to write' }),
});

const EditFileSchema = Type.Object({
  path: Type.String({
    description: 'Relative path inside project workspace to surgically edit (e.g. blueprint.json)',
  }),
  target: Type.String({ description: 'Exact existing substring to replace' }),
  replacement: Type.String({ description: 'Replacement text' }),
  replaceAll: Type.Optional(Type.Boolean({ description: 'Replace every occurrence (default: false)' })),
});

const ListFilesSchema = Type.Object({
  dir: Type.Optional(
    Type.String({
      description: 'Optional relative subdirectory (default: project root; may also pass a path inside pipelines/)',
    })
  ),
  maxDepth: Type.Optional(Type.Number({ description: 'Max recursion depth (1..4, default: 3)' })),
});

const BINARY_MEDIA_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.mp4',
  '.mov',
  '.mkv',
  '.webm',
  '.mp3',
  '.wav',
  '.m4a',
  '.flac',
  '.aac',
  '.ogg',
]);

export function createFsTools(ctx: ToolRuntimeContext): AgentTool<any, ToolResultDetails>[] {
  const readFileTool: AgentTool<any, ToolResultDetails> = {
    name: 'read_file',
    label: '读取文件',
    description:
      'Read a text/JSON/Markdown file inside the current project workspace (or read-only inside pipelines/ such as blueprint.schema.json / example_blueprint.json). NEVER use on binary images/videos/audio — use inspect_image or inspect_audio instead.',
    parameters: ReadFileSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown) {
      const params = rawParams as Static<typeof ReadFileSchema>;
      let resolved: string;
      try {
        resolved = resolveWorkspaceReadPath(ctx.projectDir, params.path);
      } catch (err) {
        return {
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
          details: { summary: `读取失败: ${params.path}` },
          isError: true,
        };
      }

      const ext = path.extname(resolved).toLowerCase();
      if (BINARY_MEDIA_EXTS.has(ext)) {
        return {
          content: [
            {
              type: 'text',
              text: '这是二进制媒体文件，请勿用 read_file 读取！查看图片请调用 inspect_image，试听音频/视频请调用 inspect_audio。',
            },
          ],
          details: { summary: `拒绝用 read_file 读取二进制媒体: ${path.basename(resolved)}` },
          isError: true,
        };
      }

      const raw = fs.readFileSync(resolved, 'utf-8');
      const lines = raw.split('\n');
      const start = Math.max(1, Math.floor(params.startLine ?? 1));
      const end = Math.min(lines.length, Math.floor(params.endLine ?? start + 299));
      const slice = lines.slice(start - 1, end);
      const numbered = slice.map((l, i) => `${start + i}: ${l}`).join('\n');
      const clipped =
        numbered.length > 32_000
          ? `${numbered.slice(0, 32_000)}\n... [truncated at 32KB; use startLine/endLine to read more]`
          : numbered;

      const name = path.basename(resolved);
      return {
        content: [
          {
            type: 'text',
            text: `File: ${resolved} (lines ${start}-${end} of ${lines.length})\n\n${clipped}`,
          },
        ],
        details: {
          summary: `读取 ${name} (${start}–${end}/${lines.length} 行)`,
          fileRefs: [{ path: resolved, name, kind: inferFileKind(resolved) }],
        },
      };
    },
  };

  const writeFileTool: AgentTool<any, ToolResultDetails> = {
    name: 'write_file',
    label: '写入文件',
    description:
      'Create or overwrite a file strictly inside the current project workspace (e.g. blueprint.json). Automatically validates JSON syntax for .json files.',
    parameters: WriteFileSchema,
    executionMode: 'sequential',
    async execute(_toolCallId, rawParams: unknown) {
      const params = rawParams as Static<typeof WriteFileSchema>;
      let resolved: string;
      try {
        resolved = resolveWorkspaceWritePath(ctx.projectDir, params.path);
      } catch (err) {
        return {
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
          details: { summary: `拒绝写入: ${params.path}` },
          isError: true,
        };
      }

      let jsonWarning = '';
      if (resolved.toLowerCase().endsWith('.json')) {
        try {
          JSON.parse(params.content);
        } catch (err) {
          return {
            content: [
              {
                type: 'text',
                text: `JSON 语法校验失败，未写入文件：${err instanceof Error ? err.message : String(err)}`,
              },
            ],
            details: { summary: `JSON 语法错误: ${path.basename(resolved)}` },
            isError: true,
          };
        }
      }

      ensureDir(path.dirname(resolved));
      fs.writeFileSync(resolved, params.content, 'utf-8');
      await ctx.onFilesChanged();

      const name = path.basename(resolved);
      const bytes = Buffer.byteLength(params.content, 'utf-8');
      return {
        content: [
          {
            type: 'text',
            text: `已写入 ${resolved} (${bytes} bytes)${jsonWarning}`,
          },
        ],
        details: {
          summary: `写入 ${name} (${bytes} B)`,
          fileRefs: [{ path: resolved, name, kind: inferFileKind(resolved) }],
        },
      };
    },
  };

  const editFileTool: AgentTool<any, ToolResultDetails> = {
    name: 'edit_file',
    label: '局部编辑文件',
    description:
      'Surgically replace a target substring in an existing project file (ideal for fast blueprint.json edits without rewriting the entire file).',
    parameters: EditFileSchema,
    executionMode: 'sequential',
    async execute(_toolCallId, rawParams: unknown) {
      const params = rawParams as Static<typeof EditFileSchema>;
      let resolved: string;
      try {
        resolved = resolveWorkspaceWritePath(ctx.projectDir, params.path);
      } catch (err) {
        return {
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
          details: { summary: `拒绝编辑: ${params.path}` },
          isError: true,
        };
      }

      if (!fs.existsSync(resolved)) {
        return {
          content: [{ type: 'text', text: `目标文件不存在: ${params.path}` }],
          details: { summary: `文件不存在: ${params.path}` },
          isError: true,
        };
      }

      const original = fs.readFileSync(resolved, 'utf-8');
      if (!original.includes(params.target)) {
        return {
          content: [{ type: 'text', text: `未在 ${path.basename(resolved)} 中找到精确匹配的 target 片段，请先 read_file 核对内容。` }],
          details: { summary: `未匹配 target: ${path.basename(resolved)}` },
          isError: true,
        };
      }

      const next = params.replaceAll
        ? original.split(params.target).join(params.replacement)
        : original.replace(params.target, params.replacement);

      if (resolved.toLowerCase().endsWith('.json')) {
        try {
          JSON.parse(next);
        } catch (err) {
          return {
            content: [
              {
                type: 'text',
                text: `编辑后的 JSON 语法无效，已中止保存：${err instanceof Error ? err.message : String(err)}`,
              },
            ],
            details: { summary: `编辑后 JSON 无效: ${path.basename(resolved)}` },
            isError: true,
          };
        }
      }

      fs.writeFileSync(resolved, next, 'utf-8');
      await ctx.onFilesChanged();

      const name = path.basename(resolved);
      return {
        content: [{ type: 'text', text: `已局部更新 ${resolved}` }],
        details: {
          summary: `局部更新 ${name}`,
          fileRefs: [{ path: resolved, name, kind: inferFileKind(resolved) }],
        },
      };
    },
  };

  const listFilesTool: AgentTool<any, ToolResultDetails> = {
    name: 'list_files',
    label: '列出工作区文件',
    description: 'List files inside the current project workspace (or a read-only pipelines/ directory).',
    parameters: ListFilesSchema,
    executionMode: 'parallel',
    async execute(_toolCallId, rawParams: unknown) {
      const params = (rawParams ?? {}) as Static<typeof ListFilesSchema>;
      const realProject = fs.realpathSync(ctx.projectDir);
      const realPipelines = fs.existsSync(PIPELINES_DIR) ? fs.realpathSync(PIPELINES_DIR) : '';
      let targetDir = realProject;

      if (params.dir && params.dir.trim()) {
        const candidate = path.isAbsolute(params.dir)
          ? path.resolve(params.dir)
          : path.resolve(realProject, params.dir);
        if (!fs.existsSync(candidate) || !fs.statSync(candidate).isDirectory()) {
          return {
            content: [{ type: 'text', text: `目录不存在: ${params.dir}` }],
            details: { summary: `目录不存在: ${params.dir}` },
            isError: true,
          };
        }
        const realTarget = fs.realpathSync(candidate);
        const insideProject = realTarget === realProject || realTarget.startsWith(realProject + path.sep);
        const insidePipelines =
          realPipelines && (realTarget === realPipelines || realTarget.startsWith(realPipelines + path.sep));
        if (!insideProject && !insidePipelines) {
          return {
            content: [{ type: 'text', text: `禁止越权访问目录: ${params.dir}` }],
            details: { summary: `拒绝访问目录` },
            isError: true,
          };
        }
        targetDir = realTarget;
      }

      const maxDepth = Math.max(1, Math.min(4, Math.floor(params.maxDepth ?? 3)));
      const lines: string[] = [];

      const walk = (dir: string, depth: number) => {
        if (depth > maxDepth || lines.length >= 250) return;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        entries.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
          if (entry.name.startsWith('.') || entry.name === '__pycache__' || entry.name === 'node_modules') {
            continue;
          }
          const full = path.join(dir, entry.name);
          const rel = path.relative(targetDir, full);
          if (entry.isDirectory()) {
            lines.push(`${rel}/`);
            walk(full, depth + 1);
          } else if (entry.isFile()) {
            const size = fs.statSync(full).size;
            const sizeStr = size >= 1_048_576 ? `${(size / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
            lines.push(`${rel} (${sizeStr})`);
          }
        }
      };

      walk(targetDir, 1);

      return {
        content: [
          {
            type: 'text',
            text: lines.length > 0 ? `Directory ${targetDir}:\n${lines.join('\n')}` : `Directory ${targetDir} is empty.`,
          },
        ],
        details: { summary: `列出 ${lines.length} 项文件/目录` },
      };
    },
  };

  return [readFileTool, writeFileTool, editFileTool, listFilesTool];
}
