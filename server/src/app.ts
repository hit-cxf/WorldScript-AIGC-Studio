import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { WEB_DIST_DIR } from './config/paths.js';
import { createApiRouter } from './routes/api.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (
          origin.startsWith('http://127.0.0.1:') ||
          origin.startsWith('http://localhost:')
        ) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: false,
    })
  );
  app.use(express.json({ limit: '4mb' }));

  // Mount REST + SSE API
  app.use('/api', createApiRouter());

  // Serve built frontend `web/dist` automatically when present
  if (fs.existsSync(WEB_DIST_DIR) && fs.existsSync(path.join(WEB_DIST_DIR, 'index.html'))) {
    app.use(
      express.static(WEB_DIST_DIR, {
        maxAge: '1h',
        index: 'index.html',
      })
    );

    // SPA fallback for non-API routes
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/api') {
        next();
        return;
      }
      res.sendFile(path.join(WEB_DIST_DIR, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'WorldScript · 我思 AIGC Studio API Server',
        slogan: '江山如话 · The World, The Word.',
        status: 'running',
        hint: 'Web UI bundle not built yet. Run `npm run build:web` or `pnpm --dir web dev` for Vite dev UI.',
      });
    });
  }

  // 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API 接口不存在', code: 'NOT_FOUND' });
  });

  // Global JSON error fallback
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : '服务器内部错误';
    res.status(500).json({ error: message, code: 'UPSTREAM_ERROR' });
  });

  return app;
}
