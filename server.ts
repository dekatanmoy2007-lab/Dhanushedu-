import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { registerApiRoutes } from './src/server/routes.ts';

dotenv.config();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works properly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Ensure Web App Manifest is always served with standard MIME type for standalone app install
  app.get('/manifest.webmanifest', (_req, res, next) => {
    const prodPath = path.resolve(process.cwd(), 'dist', 'manifest.webmanifest');
    const pubPath = path.resolve(process.cwd(), 'public', 'manifest.webmanifest');
    const target = process.env.NODE_ENV === 'production' && fs.existsSync(prodPath) ? prodPath : pubPath;
    if (fs.existsSync(target)) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(target);
      return;
    }
    next();
  });

  // Serve Android Digital Asset Links for Trusted Web Activity (TWA) verification
  app.get('/.well-known/assetlinks.json', (_req, res, next) => {
    const prodPath = path.resolve(process.cwd(), 'dist', '.well-known', 'assetlinks.json');
    const pubPath = path.resolve(process.cwd(), 'public', '.well-known', 'assetlinks.json');
    const target = process.env.NODE_ENV === 'production' && fs.existsSync(prodPath) ? prodPath : pubPath;
    if (fs.existsSync(target)) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(target);
      return;
    }
    next();
  });

  // Register API routes
  registerApiRoutes(app);

  // API error handler (multer file size / MIME errors, malformed JSON)
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof Error) {
      const code = (err as { code?: string }).code;
      if (code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File is too large. Maximum allowed size per PDF/image is 100 MB (5 GB total storage).' });
        return;
      }
      const status = (err as { status?: number }).status ?? 400;
      res.status(status >= 400 && status < 600 ? status : 400).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 3000);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      plugins: [
        {
          name: 'disable-unused-hmr-client-connect',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs') || id.endsWith('/@vite/client')) {
              return code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in Express middleware mode */',
                )
                .replace(
                  'else throw new SendBeforeConnectError("send was called before connect");',
                  'else return;',
                )
                .replace(
                  'else throw new SendBeforeConnectError("invoke was called before connect");',
                  'else return;',
                );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`DHANUSH TUITION CENTER server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
