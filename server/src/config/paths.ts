import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function findRepoRoot(startDir: string): string {
  let current = path.resolve(startDir);
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(current, 'pipelines', 'registry.json'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir, '..', '..', '..');
}

export const REPO_ROOT = findRepoRoot(__dirname);

// Load .env from repo root if present (without overriding explicit shell env vars)
const envPath = path.join(REPO_ROOT, '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

export const PIPELINES_DIR = path.join(REPO_ROOT, 'pipelines');
export const PIPELINE_REGISTRY_PATH = path.join(PIPELINES_DIR, 'registry.json');
export const WEB_DIST_DIR = path.join(REPO_ROOT, 'web', 'dist');

export function getDataDir(): string {
  const envDir = process.env.WORLDSCRIPT_DATA_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  return path.join(REPO_ROOT, '.worldscript-data');
}

export function getDemosDir(): string {
  const envDir = process.env.WORLDSCRIPT_DEMOS_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  return path.resolve(REPO_ROOT, '..');
}

export function getProjectsDir(): string {
  return path.join(getDataDir(), 'projects');
}

export function getThumbsDir(): string {
  return path.join(getDataDir(), 'thumbs');
}

export function getSettingsFilePath(): string {
  return path.join(getDataDir(), 'settings.json');
}

export function getHomeSettingsFilePath(): string {
  return path.join(os.homedir(), '.worldscript-studio', 'settings.json');
}

export function getUsdCnyRate(): number {
  const raw = Number(process.env.WORLDSCRIPT_USD_CNY_RATE);
  return Number.isFinite(raw) && raw > 0 ? raw : 7.2;
}

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}
