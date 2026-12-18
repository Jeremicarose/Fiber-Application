import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  chmodSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import express from 'express';
import { createApp } from '../server/app.js';
import { openDatabase, insert, transaction } from '../server/database.js';
import { passwordHash } from '../server/auth.js';
import { seedDemo } from '../server/seed.js';
import type { User } from '../shared/domain.js';

// This launcher never opens the business database or connects to payment nodes.
process.env.FIBER_TESTNET_SENDER_RPC_URL = '';
process.env.FIBER_TESTNET_RECIPIENT_RPC_URL = '';
process.env.KEYWAY_APP_ID = '';
const directory = resolve('artifacts/public-demo');
mkdirSync(directory, { recursive: true, mode: 0o700 });
const accountsPath = resolve(directory, 'accounts.json');
const databasePath = resolve(directory, 'akeenah.sqlite');
const db = openDatabase(databasePath);
type DemoAccount = User & { password: string };
let accounts: DemoAccount[];
if (existsSync(accountsPath)) {
  accounts = JSON.parse(readFileSync(accountsPath, 'utf8')) as DemoAccount[];
} else {
  if (Number(db.prepare('SELECT count(*) n FROM users').get()!.n) > 0)
    throw new Error('Demo account file is missing. Existing accounts were not changed.');
  accounts = (['admin', 'finance', 'approver'] as const).map((role) => ({
    id: randomUUID(),
    role,
    name: role === 'admin' ? 'Demo owner' : `Judge ${role}`,
    email: `${role}@akeenah.example`,
    password: randomBytes(18).toString('base64url'),
  }));
  const hashes = await Promise.all(accounts.map((account) => passwordHash(account.password)));
  transaction(db, () => {
    accounts.forEach(({ password: _password, ...user }, index) =>
      insert(db, 'users', { ...user, passwordHash: hashes[index] }),
    );
    seedDemo(db, accounts[0]);
  });
  writeFileSync(accountsPath, JSON.stringify(accounts, null, 2), { mode: 0o600 });
}
chmodSync(accountsPath, 0o600);

const options = {
  origin: 'https://not-ready.invalid',
  secure: true,
  production: true,
  defaultDataset: 'demo' as const,
};
const app = express();
app.use('/api', (req, res, next) => {
  if (req.method === 'POST' && /\/(?:fiber|providers\/[^/]+)\/execute\/?$/.test(req.path)) {
    res.status(403).json({ error: 'Payment execution is disabled in this public demonstration.' });
    return;
  }
  next();
});
app.use(createApp(db, options));
app.get('/__demo/banner.css', (_req, res) =>
  res
    .type('css')
    .send(
      '.public-demo-banner{padding:9px 20px;text-align:center;background:#edf6f3;color:#20312c;border-bottom:1px solid #cde2d8;font:13px/1.5 system-ui}.public-demo-banner a{color:#1f6a5a;font-weight:600}',
    ),
);
app.get(/^\/docs$/, (_req, res) => res.redirect('/docs/'));
app.get('/docs/', (_req, res) => res.sendFile(resolve('dist/docs/index.html')));
app.use(express.static(resolve('dist'), { index: false }));
const html = readFileSync(resolve('dist/index.html'), 'utf8')
  .replace('</head>', '<link rel="stylesheet" href="/__demo/banner.css" /></head>')
  .replace(
    '<body>',
    '<body><aside class="public-demo-banner">Public judge demo · Fictional records · Payment execution disabled · <a href="/docs/">Read the guide</a></aside>',
  );
app.get('/{*path}', (_req, res) => res.type('html').send(html));
const server = createServer(app);
const port = Number(process.env.DEMO_PORT || 3189);
await new Promise<void>((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', resolve);
});
const executable =
  process.env.CLOUDFLARED_PATH ||
  (existsSync('artifacts/tools/cloudflared')
    ? resolve('artifacts/tools/cloudflared')
    : 'cloudflared');
const tunnel = spawn(
  executable,
  [
    'tunnel',
    '--url',
    `http://127.0.0.1:${port}`,
    '--protocol',
    'http2',
    '--edge-ip-version',
    '4',
    '--no-autoupdate',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);
const logPath = resolve(directory, 'tunnel.log');
let published = false;
function output(chunk: Buffer) {
  const message = chunk.toString();
  appendFileSync(logPath, message);
  const match = message.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/);
  if (!match || published) return;
  published = true;
  options.origin = match[0];
  writeFileSync(resolve(directory, 'url.txt'), `${options.origin}\n`);
  const access = [
    'AKEENAH FLOW — PRIVATE DEMO ACCESS',
    `Application: ${options.origin}`,
    `Documentation: ${options.origin}/docs/`,
    '',
    'Share Finance and Approver access privately with judges. Keep Owner access private.',
    ...accounts.flatMap((account) => [
      '',
      `${account.name} (${account.role})`,
      `Email: ${account.email}`,
      `Password: ${account.password}`,
    ]),
    '',
    'This is a separate fictional database. No payment execution is enabled.',
    'The URL stops working when this process, computer or internet connection stops.',
    'Restarting the tunnel creates a different public URL.',
  ];
  writeFileSync(resolve(directory, 'access.txt'), `${access.join('\n')}\n`, { mode: 0o600 });
  chmodSync(resolve(directory, 'access.txt'), 0o600);
  console.log(
    `Public demo: ${options.origin}\nDocs: ${options.origin}/docs/\nPrivate access details: artifacts/public-demo/access.txt`,
  );
}
tunnel.stdout.on('data', output);
tunnel.stderr.on('data', output);
const awake =
  process.platform === 'darwin'
    ? spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' })
    : undefined;
awake?.on('error', () => {});
let closing = false;
function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  tunnel.kill('SIGTERM');
  awake?.kill('SIGTERM');
  server.closeAllConnections();
  server.close(() => {
    db.close();
    process.exit(code);
  });
}
tunnel.on('error', (error) => {
  console.error(`Tunnel could not start: ${error.message}`);
  shutdown(1);
});
tunnel.on('exit', (code) => {
  if (!closing) {
    console.error(`Tunnel stopped (${code}). See artifacts/public-demo/tunnel.log.`);
    shutdown(1);
  }
});
process.once('SIGINT', () => shutdown());
process.once('SIGTERM', () => shutdown());
console.log(
  'Starting a free, temporary demo tunnel. Business records and payment nodes are not exposed.',
);
