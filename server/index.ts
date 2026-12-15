import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import { openDatabase } from './database.js';
import { createApp } from './app.js';
if (existsSync('.env')) process.loadEnvFile('.env');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const production = process.env.NODE_ENV === 'production';
const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;
const secure = process.env.COOKIE_SECURE === 'true';
if (production && (!secure || !origin.startsWith('https://')))
  throw new Error(
    'Production requires COOKIE_SECURE=true and an HTTPS APP_ORIGIN. Terminate TLS at your reverse proxy.',
  );
const db = openDatabase(process.env.DATABASE_PATH || './data/akeenah.sqlite');
const app = createApp(db, { origin, secure, production });
const server = createHttpServer(app);
let vite: Awaited<ReturnType<(typeof import('vite'))['createServer']>> | undefined;
if (production) {
  app.use(express.static(resolve('dist')));
  app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  vite = await createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
}
server.listen(port, host, () =>
  console.log(`Akeenah Flow: ${origin} (listening on ${host}:${port})`),
);
async function shutdown() {
  server.close();
  await vite?.close();
  db.close();
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
