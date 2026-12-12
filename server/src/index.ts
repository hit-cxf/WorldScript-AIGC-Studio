import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { ensureDir, getDataDir, getProjectsDir, WEB_DIST_DIR } from './config/paths.js';
import { getSanitizedSettings } from './config/settings.js';
import { warmDemoPosters } from './pipelines/registry.js';

export * from './types/contract.js';
export * from './config/paths.js';
export * from './config/providers.js';
export * from './config/settings.js';
export * from './pipelines/registry.js';
export * from './store/project-store.js';
export * from './utils/media-scanner.js';
export * from './utils/path-guard.js';
export * from './harness/model-factory.js';
export * from './harness/session.js';
export { createApp } from './app.js';

export interface StartServerOptions {
  port?: number;
  host?: string;
  silent?: boolean;
}

export interface RunningStudioServer {
  server: http.Server;
  url: string;
  host: string;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(opts: StartServerOptions = {}): Promise<RunningStudioServer> {
  ensureDir(getDataDir());
  ensureDir(getProjectsDir());

  const host = opts.host || process.env.WORLDSCRIPT_HOST || '127.0.0.1';
  const port = opts.port ?? (Number(process.env.WORLDSCRIPT_PORT) || 3847);

  // Warm demo thumbnails in background so Home page loads instantly with crisp JPEGs
  void warmDemoPosters();

  const app = createApp();
  const server = await new Promise<http.Server>((resolve, reject) => {
    const srv = app.listen(port, host, () => resolve(srv));
    srv.on('error', reject);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;

  if (!opts.silent) {
    const s = getSanitizedSettings();
    console.log(`\n<|> WorldScript · 我思 AIGC Studio Server running at ${url}`);
    console.log(`    江山如话 · The World, The Word.`);
    console.log(`    Provider: ${s.provider} | Model: ${s.model} | Key: ${s.apiKeyConfigured ? s.apiKeyMasked : 'NOT CONFIGURED'}`);
    console.log(`    Data Dir: ${getDataDir()}`);
    console.log(`    Web UI:   ${WEB_DIST_DIR}\n`);
  }

  return {
    server,
    url,
    host,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

// Auto-start when invoked directly (e.g. `node server/dist/index.js` or `tsx server/src/index.ts`)
const currentFile = fileURLToPath(import.meta.url);
const entryArg = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entryArg === currentFile) {
  void startServer().catch((err) => {
    console.error('Failed to start WorldScript · 我思 server:', err);
    process.exit(1);
  });
}
