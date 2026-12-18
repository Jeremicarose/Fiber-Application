import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import { openDatabase } from './database.js';
import { createApp } from './app.js';
import { ensureDemoSetup, isDemoMode } from './demo.js';
if (existsSync('.env')) process.loadEnvFile('.env');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const production = process.env.NODE_ENV === 'production';
const demoMode = isDemoMode(process.env);
const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;
const secure = process.env.COOKIE_SECURE === 'true';
if (production && (!secure || !origin.startsWith('https://')))
  throw new Error(
    'Production requires COOKIE_SECURE=true and an HTTPS APP_ORIGIN. Terminate TLS at your reverse proxy.',
  );
if (demoMode) {
  process.env.FIBER_TESTNET_SENDER_RPC_URL = '';
  process.env.FIBER_TESTNET_RECIPIENT_RPC_URL = '';
  process.env.KEYWAY_APP_ID = '';
}
const db = openDatabase(process.env.DATABASE_PATH || './data/akeenah.sqlite');
if (demoMode) {
  const result = await ensureDemoSetup(db, process.env);
  console.log(
    `Public demo mode enabled (createdUsers=${result.createdUsers}, seededDemo=${result.seededDemo}, createdComparison=${result.createdComparison}).`,
  );
}
const app = createApp(db, {
  origin,
  secure,
  production,
  demoMode,
  defaultDataset: demoMode ? 'demo' : undefined,
  trustProxy: production,
});
const server = createHttpServer(app);
let vite: Awaited<ReturnType<(typeof import('vite'))['createServer']>> | undefined;
if (production) {
  app.get(/^\/docs$/, (_req, res) => res.redirect('/docs/'));
  if (demoMode) {
    app.get('/docs/', (_req, res) => res.sendFile(resolve('dist/docs/index.html')));
    app.get('/__demo/banner.css', (_req, res) =>
      res
        .type('css')
        .send(
          '.public-demo-banner{padding:9px 20px;text-align:center;background:#edf6f3;color:#20312c;border-bottom:1px solid #cde2d8;font:13px/1.5 system-ui}.public-demo-banner a{color:#1f6a5a;font-weight:600}',
        ),
    );
    app.use(express.static(resolve('dist'), { index: false }));
    const html = readFileSync(resolve('dist/index.html'), 'utf8')
      .replace('</head>', '<link rel="stylesheet" href="/__demo/banner.css" /></head>')
      .replace(
        '<body>',
        '<body><aside class="public-demo-banner">Public judge demo · Fictional records · Payment execution disabled · <a href="/docs/">Read the guide</a></aside>',
      );
    app.get('/{*path}', (_req, res) => res.type('html').send(html));
  } else {
    app.use(express.static(resolve('dist')));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve('dist/index.html')));
  }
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
