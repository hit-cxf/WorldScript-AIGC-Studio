import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import {
  getSanitizedSettings,
  saveSettings,
  testSettingsConnection,
} from '../config/settings.js';
import { SessionError, sessionManager } from '../harness/session.js';
import {
  buildStreamUrl,
  listDemoGroupsAsync,
  listPipelines,
  registerPipeline,
} from '../pipelines/registry.js';
import {
  compileAnnotationsPrompt,
  createAnnotation,
  createProject,
  deleteAnnotation,
  deleteProject,
  getProjectDetail,
  getProjectDir,
  listProjects,
  projectExists,
  readAnnotations,
  readSubagent,
  readSubagents,
  updateAnnotation,
  updateProjectMeta,
} from '../store/project-store.js';
import type {
  AnnotationTag,
  AspectRatioOption,
  FilePreviewResponse,
} from '../types/contract.js';
import {
  inferFileKind,
  inferMimeType,
  readMediaManifest,
  scanWorkspaceFiles,
} from '../utils/media-scanner.js';
import { assertReadablePath, PathGuardError } from '../utils/path-guard.js';

const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;

function sendError(res: Response, status: number, error: string, code: string): void {
  res.status(status).json({ error, code });
}

export function createApiRouter(): Router {
  const router = Router();

  // ── 2.1 Health ──────────────────────────────────────────────────────────────
  router.get('/health', (_req, res) => {
    const s = getSanitizedSettings();
    res.json({
      ok: true,
      service: 'WorldScript-AIGC-Studio',
      name: 'WorldScript · 我思',
      slogan: '江山如话 · The World, The Word.',
      version: '1.0.0',
      harness: '@earendil-works/pi-agent-core@1.10.0',
      apiKeyConfigured: Boolean(s.apiKeyConfigured),
      activeProvider: s.provider,
      activeModel: s.model,
    });
  });

  // ── 2.2 Demos Showcase (grouped by pipeline) ────────────────────────────────
  router.get('/demos', async (_req, res) => {
    try {
      const groups = await listDemoGroupsAsync();
      res.json(groups);
    } catch (err) {
      sendError(res, 500, err instanceof Error ? err.message : '加载 Demo 列表失败', 'UPSTREAM_ERROR');
    }
  });

  // ── 3. Settings & Provider Presets ──────────────────────────────────────────
  router.get('/settings', (_req, res) => {
    res.json(getSanitizedSettings());
  });

  router.put('/settings', (req, res) => {
    try {
      const updated = saveSettings(req.body ?? {});
      res.json(updated);
    } catch (err) {
      sendError(res, 400, err instanceof Error ? err.message : '更新设置失败', 'INVALID_REQUEST');
    }
  });

  router.post('/settings/test', async (req, res) => {
    try {
      const result = await testSettingsConnection(req.body ?? {});
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // ── 4. Extensible Pipeline Registry ─────────────────────────────────────────
  router.get('/pipelines', (_req, res) => {
    res.json(listPipelines());
  });

  router.post('/pipelines', (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.id || !body.name || !body.description) {
        sendError(res, 400, '注册管线需提供 id、name、description', 'INVALID_REQUEST');
        return;
      }
      const registered = registerPipeline(body);
      res.status(201).json(registered);
    } catch (err) {
      sendError(res, 400, err instanceof Error ? err.message : '注册管线失败', 'INVALID_REQUEST');
    }
  });

  // ── 5. Projects CRUD ────────────────────────────────────────────────────────
  router.get('/projects', (_req, res) => {
    res.json(listProjects());
  });

  router.post('/projects', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        title?: string;
        pipelineId?: string;
        aspectRatio?: AspectRatioOption;
        stylePreset?: string;
        initialPrompt?: string;
        autoStart?: boolean;
      };
      const detail = await createProject({
        title: body.title?.trim() || '新建创作项目',
        pipelineId: body.pipelineId,
        aspectRatio: body.aspectRatio,
        stylePreset: body.stylePreset,
      });

      if (body.autoStart && body.initialPrompt?.trim()) {
        const session = sessionManager.getOrCreate(detail.id);
        try {
          await session.startTurn({ message: body.initialPrompt.trim() });
        } catch {
          // leave project created even if autoStart failed (e.g. missing key)
        }
      }

      res.status(201).json(detail);
    } catch (err) {
      sendError(res, 400, err instanceof Error ? err.message : '创建项目失败', 'INVALID_REQUEST');
    }
  });

  router.get('/projects/:id', async (req, res) => {
    const detail = await getProjectDetail(req.params.id);
    if (!detail) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    res.json(detail);
  });

  router.patch('/projects/:id', (req, res) => {
    const body = (req.body ?? {}) as {
      title?: string;
      aspectRatio?: AspectRatioOption;
      stylePreset?: string;
    };
    const updated = updateProjectMeta(req.params.id, {
      title: body.title,
      aspectRatio: body.aspectRatio,
      stylePreset: body.stylePreset,
    });
    if (!updated) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    res.json(updated);
  });

  router.delete('/projects/:id', (req, res) => {
    sessionManager.abortAndRemove(req.params.id);
    const removed = deleteProject(req.params.id);
    if (!removed) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    res.status(204).end();
  });

  // ── 6. Chat Execution, SSE Stream & Abort ───────────────────────────────────
  router.post('/projects/:id/chat', async (req, res) => {
    const projectId = req.params.id;
    if (!projectExists(projectId)) {
      sendError(res, 404, `项目不存在: ${projectId}`, 'NOT_FOUND');
      return;
    }
    const body = (req.body ?? {}) as {
      message?: string;
      annotationIds?: string[];
      model?: string;
    };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      sendError(res, 400, '消息内容不能为空', 'INVALID_REQUEST');
      return;
    }

    try {
      const session = sessionManager.getOrCreate(projectId);
      const { runId, messageId, userMessageId } = await session.startTurn({
        message,
        annotationIds: Array.isArray(body.annotationIds) ? body.annotationIds : undefined,
        modelOverride: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined,
      });
      res.status(202).json({ runId, messageId, userMessageId });
    } catch (err) {
      if (err instanceof SessionError) {
        sendError(res, err.status, err.message, err.code);
        return;
      }
      sendError(res, 500, err instanceof Error ? err.message : '启动对话失败', 'UPSTREAM_ERROR');
    }
  });

  router.get('/projects/:id/events', (req, res) => {
    const projectId = req.params.id;
    if (!projectExists(projectId)) {
      sendError(res, 404, `项目不存在: ${projectId}`, 'NOT_FOUND');
      return;
    }
    const session = sessionManager.getOrCreate(projectId);
    session.attachSseClient(res);
  });

  router.post('/projects/:id/abort', (req, res) => {
    const projectId = req.params.id;
    if (!projectExists(projectId)) {
      sendError(res, 404, `项目不存在: ${projectId}`, 'NOT_FOUND');
      return;
    }
    const session = sessionManager.get(projectId);
    session?.abort();
    if (!session?.isRunning()) {
      updateProjectMeta(projectId, { status: 'idle' });
    }
    res.status(204).end();
  });

  // ── 7. Subagents, Media Library & Workspace Files ───────────────────────────
  router.get('/projects/:id/subagents', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    res.json(readSubagents(req.params.id));
  });

  router.get('/projects/:id/subagents/:subagentId', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    const sub = readSubagent(req.params.id, req.params.subagentId);
    if (!sub) {
      sendError(res, 404, `子智能体记录不存在: ${req.params.subagentId}`, 'NOT_FOUND');
      return;
    }
    res.json(sub);
  });

  router.get('/projects/:id/media', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    res.json(readMediaManifest(getProjectDir(req.params.id)));
  });

  router.get('/projects/:id/files', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    res.json(scanWorkspaceFiles(getProjectDir(req.params.id)));
  });

  // ── 7.4 File Preview ────────────────────────────────────────────────────────
  router.get('/files/preview', (req, res) => {
    try {
      const requestedPath = String(req.query.path ?? '');
      const realPath = assertReadablePath(requestedPath);
      const stat = fs.statSync(realPath);
      const kind = inferFileKind(realPath);
      const mimeType = inferMimeType(realPath);
      const name = path.basename(realPath);

      if (kind === 'video' || kind === 'audio' || kind === 'image') {
        const resp: FilePreviewResponse = {
          path: realPath,
          name,
          kind,
          mimeType,
          sizeBytes: stat.size,
          streamUrl: buildStreamUrl(realPath),
        };
        res.json(resp);
        return;
      }

      const truncated = stat.size > MAX_TEXT_PREVIEW_BYTES;
      const bytesToRead = Math.min(stat.size, MAX_TEXT_PREVIEW_BYTES);
      const buf = Buffer.alloc(bytesToRead);
      const fd = fs.openSync(realPath, 'r');
      try {
        fs.readSync(fd, buf, 0, bytesToRead, 0);
      } finally {
        fs.closeSync(fd);
      }

      const resp: FilePreviewResponse = {
        path: realPath,
        name,
        kind,
        mimeType,
        sizeBytes: stat.size,
        content: buf.toString('utf-8'),
        truncated,
      };
      res.json(resp);
    } catch (err) {
      if (err instanceof PathGuardError) {
        sendError(res, err.status, err.message, err.code);
        return;
      }
      sendError(res, 500, err instanceof Error ? err.message : '预览文件失败', 'UPSTREAM_ERROR');
    }
  });

  // ── 7.5 File Binary Streaming with RFC 7233 HTTP 206 Partial Content Range ──
  const handleStream = (req: Request, res: Response, headOnly: boolean) => {
    try {
      const requestedPath = String(req.query.path ?? '');
      const realPath = assertReadablePath(requestedPath);
      const stat = fs.statSync(realPath);
      const totalSize = stat.size;
      const mimeType = inferMimeType(realPath);
      const rangeHeader = req.headers.range;

      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=60');

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        let start: number;
        let end: number;
        if (match[1] === '' && match[2] !== '') {
          // Suffix byte range: bytes=-500
          const suffix = Number(match[2]);
          start = Math.max(0, totalSize - suffix);
          end = totalSize - 1;
        } else {
          start = Number(match[1]);
          end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
        }

        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < 0 ||
          start >= totalSize ||
          end < start
        ) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        const chunkLength = end - start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.setHeader('Content-Length', String(chunkLength));

        if (headOnly) {
          res.end();
          return;
        }

        const stream = fs.createReadStream(realPath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.destroy();
        });
        req.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', String(totalSize));
      if (headOnly) {
        res.end();
        return;
      }
      const stream = fs.createReadStream(realPath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      req.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (err) {
      if (err instanceof PathGuardError) {
        sendError(res, err.status, err.message, err.code);
        return;
      }
      sendError(res, 500, err instanceof Error ? err.message : '流式读取失败', 'UPSTREAM_ERROR');
    }
  };

  router.get('/files/stream', (req, res) => handleStream(req, res, false));
  router.head('/files/stream', (req, res) => handleStream(req, res, true));

  // ── 8. Video Editor Review Annotations ──────────────────────────────────────
  router.get('/projects/:id/annotations', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    const videoPath = typeof req.query.videoPath === 'string' ? req.query.videoPath : undefined;
    res.json(readAnnotations(req.params.id, videoPath));
  });

  router.post('/projects/:id/annotations', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    const body = (req.body ?? {}) as {
      videoPath?: string;
      videoName?: string;
      type?: 'point' | 'range';
      startSec?: number;
      endSec?: number;
      tag?: AnnotationTag;
      note?: string;
    };
    if (!body.videoPath || typeof body.startSec !== 'number' || !body.note?.trim()) {
      sendError(res, 400, '创建批注需提供 videoPath、startSec 与 note', 'INVALID_REQUEST');
      return;
    }
    const created = createAnnotation(req.params.id, {
      videoPath: body.videoPath,
      videoName: body.videoName,
      type: body.type === 'range' ? 'range' : 'point',
      startSec: body.startSec,
      endSec: body.endSec,
      tag: body.tag || '画面/构图',
      note: body.note,
    });
    res.status(201).json(created);
  });

  router.post('/projects/:id/annotations/compile', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    const body = (req.body ?? {}) as {
      annotationIds?: string[];
      extraInstruction?: string;
    };
    const result = compileAnnotationsPrompt(
      req.params.id,
      Array.isArray(body.annotationIds) ? body.annotationIds : undefined,
      body.extraInstruction
    );
    res.json({
      prompt: result.prompt,
      annotationIds: result.annotationIds,
      count: result.count,
    });
  });

  router.patch('/projects/:id/annotations/:annotationId', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.resolved !== undefined && typeof body.resolved !== 'boolean') {
      sendError(res, 400, 'resolved 字段必须为布尔值 true 或 false', 'INVALID_REQUEST');
      return;
    }
    const updated = updateAnnotation(req.params.id, req.params.annotationId, body);
    if (!updated) {
      sendError(res, 404, `批注不存在: ${req.params.annotationId}`, 'NOT_FOUND');
      return;
    }
    res.json(updated);
  });

  router.delete('/projects/:id/annotations/:annotationId', (req, res) => {
    if (!projectExists(req.params.id)) {
      sendError(res, 404, `项目不存在: ${req.params.id}`, 'NOT_FOUND');
      return;
    }
    const ok = deleteAnnotation(req.params.id, req.params.annotationId);
    if (!ok) {
      sendError(res, 404, `批注不存在: ${req.params.annotationId}`, 'NOT_FOUND');
      return;
    }
    res.status(204).end();
  });

  return router;
}
