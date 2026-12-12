import fs from 'node:fs';
import path from 'node:path';
import {
  ensureDir,
  getProjectsDir,
  getThumbsDir,
  PIPELINES_DIR,
  REPO_ROOT,
} from '../config/paths.js';
import { getAllowedDemoDirs } from '../pipelines/registry.js';

export class PathGuardError extends Error {
  status: number;
  code: 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_REQUEST';

  constructor(message: string, status: number, code: 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_REQUEST') {
    super(message);
    this.name = 'PathGuardError';
    this.status = status;
    this.code = code;
  }
}

const BLOCKED_FILENAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  'settings.json',
  '.DS_Store',
]);

function isPathInside(targetRealPath: string, rootRealPath: string): boolean {
  if (targetRealPath === rootRealPath) return true;
  return targetRealPath.startsWith(rootRealPath + path.sep);
}

function hasBlockedSegment(filePath: string, rootRealPath: string): boolean {
  const rel = path.relative(rootRealPath, filePath);
  if (!rel || rel.startsWith('..')) return true;
  const parts = rel.split(path.sep);
  for (const part of parts) {
    if (!part) continue;
    if (BLOCKED_FILENAMES.has(part)) return true;
    if (part === '.git' || part.startsWith('.env')) return true;
  }
  return false;
}

export function getReadableRootDirs(): string[] {
  ensureDir(getProjectsDir());
  ensureDir(getThumbsDir());
  const roots: string[] = [];
  for (const dir of [getProjectsDir(), getThumbsDir(), PIPELINES_DIR, ...getAllowedDemoDirs()]) {
    if (fs.existsSync(dir)) {
      try {
        roots.push(fs.realpathSync(dir));
      } catch {
        // ignore unresolvable root
      }
    }
  }
  return roots;
}

/**
 * Validates that `requestedPath` exists on disk and resolves strictly within
 * an allowlisted read root (projects, demo directories, pipelines, or thumb cache).
 */
export function assertReadablePath(requestedPath: string): string {
  if (!requestedPath || typeof requestedPath !== 'string') {
    throw new PathGuardError('缺少文件路径参数 path', 400, 'INVALID_REQUEST');
  }
  let normalized = path.resolve(requestedPath);
  if (!fs.existsSync(normalized) && !path.isAbsolute(requestedPath)) {
    const repoCandidate = path.resolve(REPO_ROOT, requestedPath);
    if (fs.existsSync(repoCandidate)) {
      normalized = repoCandidate;
    }
  }
  if (!fs.existsSync(normalized)) {
    throw new PathGuardError(`文件不存在: ${path.basename(normalized)}`, 404, 'NOT_FOUND');
  }

  let realTarget: string;
  try {
    realTarget = fs.realpathSync(normalized);
  } catch {
    throw new PathGuardError('无法解析文件路径', 404, 'NOT_FOUND');
  }

  const stat = fs.statSync(realTarget);
  if (!stat.isFile()) {
    throw new PathGuardError('目标路径不是可读文件', 400, 'INVALID_REQUEST');
  }

  const allowedRoots = getReadableRootDirs();
  for (const root of allowedRoots) {
    if (isPathInside(realTarget, root)) {
      if (hasBlockedSegment(realTarget, root)) {
        throw new PathGuardError('禁止访问敏感文件或隐藏配置文件', 403, 'FORBIDDEN');
      }
      return realTarget;
    }
  }

  throw new PathGuardError('路径超出允许访问的工作区/管线/演示目录范围', 403, 'FORBIDDEN');
}

/**
 * Resolves a relative or absolute path for agent workspace read access.
 * Allows reading inside `projectDir` OR read-only inside `PIPELINES_DIR`.
 */
export function resolveWorkspaceReadPath(projectDir: string, inputPath: string): string {
  const realProject = fs.realpathSync(projectDir);
  let candidate = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(realProject, inputPath);

  // Convenience: allow repo-relative "pipelines/..." read-only references
  if (!fs.existsSync(candidate) && !path.isAbsolute(inputPath)) {
    const cleanRel = inputPath.replace(/^\.?\//, '');
    if (cleanRel.startsWith('pipelines/')) {
      const pipelineCandidate = path.resolve(PIPELINES_DIR, cleanRel.slice('pipelines/'.length));
      if (fs.existsSync(pipelineCandidate)) {
        candidate = pipelineCandidate;
      }
    }
  }

  if (!fs.existsSync(candidate)) {
    throw new PathGuardError(`文件不存在: ${inputPath}`, 404, 'NOT_FOUND');
  }
  const realTarget = fs.realpathSync(candidate);

  if (isPathInside(realTarget, realProject) && !hasBlockedSegment(realTarget, realProject)) {
    return realTarget;
  }

  if (fs.existsSync(PIPELINES_DIR)) {
    const realPipelines = fs.realpathSync(PIPELINES_DIR);
    if (isPathInside(realTarget, realPipelines) && !hasBlockedSegment(realTarget, realPipelines)) {
      return realTarget;
    }
  }

  throw new PathGuardError(
    `禁止越权读取工作区外文件: ${inputPath}`,
    403,
    'FORBIDDEN'
  );
}

/**
 * Resolves a relative or absolute path for agent workspace WRITE access.
 * Strictly confined inside `projectDir` (even parent symlinks are checked).
 */
export function resolveWorkspaceWritePath(projectDir: string, inputPath: string): string {
  const realProject = fs.realpathSync(projectDir);
  const candidate = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(realProject, inputPath);

  const rel = path.relative(realProject, candidate);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new PathGuardError(
      `禁止向项目目录之外写入文件: ${inputPath}`,
      403,
      'FORBIDDEN'
    );
  }

  if (hasBlockedSegment(candidate, realProject)) {
    throw new PathGuardError(`禁止写入受保护文件: ${inputPath}`, 403, 'FORBIDDEN');
  }

  // Verify existing ancestor directory does not symlink outside projectDir
  let probe = path.dirname(candidate);
  while (!fs.existsSync(probe) && probe !== path.dirname(probe)) {
    probe = path.dirname(probe);
  }
  if (fs.existsSync(probe)) {
    const realAncestor = fs.realpathSync(probe);
    if (!isPathInside(realAncestor, realProject)) {
      throw new PathGuardError('检测到符号链接越界，拒绝写入', 403, 'FORBIDDEN');
    }
  }

  return candidate;
}
