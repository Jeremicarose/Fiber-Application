import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { buildDesk } from '../shared/desk.js';
import { type User } from '../shared/domain.js';
import { AppError, audit, insert, snapshot, transaction, type DB } from './database.js';
import { accountSchema, dataset } from './validation.js';
import {
  auth,
  createSession,
  passwordHash,
  requireRole,
  sessionHash,
  verifyPassword,
} from './auth.js';
import {
  createPayment,
  reconcilePayment,
  saveOrder,
  saveParty,
  transitionPayment,
  paymentPreparation,
  suggestedReference,
  reviewPayment,
  replaceFailedPayment,
} from './service.js';
import { providers, findProvider } from './providers/index.js';
import {
  executeFiberTestnetPayment,
  refreshFiberPaymentStatus,
} from './providers/fiber-executor.js';
import { recordedMutation, recordedAsyncMutation } from './requests.js';
import { seedDemo } from './seed.js';
import { mountSupplierDemo } from './supplier-demo-routes.js';
import { contentSecurityPolicy, walletConfig } from './wallet-config.js';
export function createApp(
  db: DB,
  options: {
    origin: string;
    secure: boolean;
    production?: boolean;
    defaultDataset?: 'live' | 'demo';
    demoMode?: boolean;
    trustProxy?: boolean;
  },
) {
  const demoMode = Boolean(options.demoMode);
  const defaultDataset = options.defaultDataset ?? (demoMode ? 'demo' : undefined);
  const resolveDataset = (raw: unknown) => {
    const parsed = dataset.parse(raw || defaultDataset || 'live');
    if (demoMode && parsed !== 'demo')
      throw new AppError(403, 'Only fictional demo records are available in public demo mode.');
    return parsed;
  };
  const assertDemoDataset = (body: unknown) => {
    if (
      demoMode &&
      body &&
      typeof body === 'object' &&
      'dataset' in body &&
      (body as { dataset?: unknown }).dataset !== undefined &&
      (body as { dataset?: unknown }).dataset !== 'demo'
    )
      throw new AppError(403, 'Only fictional demo records are available in public demo mode.');
  };
  const app = express();
  app.disable('x-powered-by');
  if (options.trustProxy) app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    if (options.production)
      res.setHeader(
        'Content-Security-Policy',
        contentSecurityPolicy(!demoMode && !!walletConfig().appId),
      );
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('origin') !== options.origin)
      return next(
        new AppError(403, 'Requests must come from this application’s configured origin.'),
      );
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  const attempts = new Map<string, { count: number; reset: number }>();
  app.use(['/api/auth/login', '/api/auth/setup'], (req, _res, next) => {
    if (req.method !== 'POST') return next();
    const key = req.ip || 'local';
    if (attempts.size > 1000)
      for (const [k, a] of attempts) if (a.reset < Date.now()) attempts.delete(k);
    const previous = attempts.get(key);
    const entry =
      previous && previous.reset > Date.now()
        ? previous
        : { count: 0, reset: Date.now() + 15 * 60_000 };
    entry.count++;
    attempts.set(key, entry);
    if (entry.count > 20)
      return next(new AppError(429, 'Too many sign-in attempts. Try again in 15 minutes.'));
    next();
  });
  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });
  app.get('/api/wallet/config', (_req, res) =>
    res.json(
      demoMode ? { provider: 'keyway', appId: null, network: 'ckb-testnet' } : walletConfig(),
    ),
  );
  app.get('/api/auth/setup', (_req, res) =>
    res.json({
      needsSetup: demoMode
        ? false
        : !(db.prepare('SELECT count(*) n FROM users').get()!.n as number),
      ...(demoMode ? { demoMode: true } : {}),
    }),
  );
  app.post('/api/auth/setup', async (req, res) => {
    if (demoMode)
      throw new AppError(
        403,
        'Public demo workspace is pre-configured. Sign in with the provided demo credentials.',
      );
    const data = accountSchema
      .omit({ role: true })
      .extend({ loadDemo: z.boolean().default(false) })
      .parse(req.body);
    const hash = await passwordHash(data.password);
    const user: User = { id: randomUUID(), name: data.name, email: data.email, role: 'admin' };
    transaction(db, () => {
      if ((db.prepare('SELECT count(*) n FROM users').get()!.n as number) > 0)
        throw new AppError(409, 'Workspace is already configured. Sign in instead.');
      insert(db, 'users', { ...user, passwordHash: hash });
    });
    if (data.loadDemo) seedDemo(db, user);
    createSession(db, res, user.id, options.secure);
    res.status(201).json({ user, dataset: data.loadDemo ? 'demo' : 'live' });
  });
  app.post('/api/auth/login', async (req, res) => {
    const data = z
      .object({ email: z.email().max(254), password: z.string().min(1).max(128) })
      .parse(req.body);
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(data.email.toLowerCase());
    // A dummy hash keeps the expensive password check on both paths.
    const hash =
      (row?.passwordHash as string) || '00000000000000000000000000000000:' + '00'.repeat(64);
    if (!(await verifyPassword(data.password, hash)) || !row)
      throw new AppError(401, 'Email or password is incorrect.');
    const user = { id: row.id, name: row.name, email: row.email, role: row.role };
    createSession(db, res, user.id as string, options.secure);
    res.json({ user, ...(defaultDataset ? { dataset: defaultDataset } : {}) });
  });
  app.use('/api', auth(db));
  if (demoMode) {
    app.post('/api/demo/supplier-comparison/verify-testnet', (_req, _res, next) =>
      next(new AppError(403, 'Live Fiber network checks are disabled in public demo mode.')),
    );
  }
  mountSupplierDemo(app, db);
  app.get('/api/auth/me', (_req, res) =>
    res.json({
      user: res.locals.user,
      ...(defaultDataset ? { defaultDataset } : {}),
      ...(demoMode ? { demoMode: true } : {}),
    }),
  );
  app.post('/api/auth/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE hash=?').run(sessionHash(req));
    res.clearCookie('af_session', {
      path: '/',
      httpOnly: true,
      secure: options.secure,
      sameSite: 'strict',
    });
    res.json({ ok: true });
  });
  app.get('/api/desk', (req, res) => {
    const data = snapshot(db, resolveDataset(req.query.dataset));
    res.json({ ...data, desk: buildDesk(data, (res.locals.user as User).role) });
  });
  app.get('/api/snapshot', (req, res) => res.json(snapshot(db, resolveDataset(req.query.dataset))));
  app.get('/api/providers', (_req, res) =>
    res.json(
      providers.map((p) => {
        const cap = p.capabilities();
        return demoMode
          ? {
              id: p.id,
              ...cap,
              execute: false,
              trackNetworkStatus: false,
              reason:
                p.id === 'manual'
                  ? 'Fictional demo mode. Record simulated manual steps only; no real funds are sent.'
                  : 'Payment execution and live Fiber network checks are disabled in public demo mode.',
            }
          : { id: p.id, ...cap };
      }),
    ),
  );
  app.post('/api/providers/:provider/execute', requireRole('admin', 'finance'), (req, _res) => {
    if (demoMode) throw new AppError(403, 'Payment execution is disabled in public demo mode.');
    const provider = findProvider(req.params.provider);
    if (!provider) throw new AppError(404, 'Provider not found.');
    provider.execute();
  });
  app.post('/api/payments/:id/fiber/execute', requireRole('admin', 'finance'), async (req, res) => {
    if (demoMode) throw new AppError(403, 'Payment execution is disabled in public demo mode.');
    const body = z.object({ version: z.number().int().positive() }).strict().parse(req.body);
    const result = await recordedAsyncMutation(
      db,
      res.locals.user,
      req.method + ' ' + req.path,
      req.body,
      req.get('Idempotency-Key'),
      async () =>
        executeFiberTestnetPayment(db, req.params.id as string, res.locals.user, body.version),
    );
    res.json(result);
  });
  app.post('/api/payments/:id/fiber/refresh', requireRole('admin', 'finance'), async (req, res) => {
    if (demoMode)
      throw new AppError(403, 'Live Fiber network checks are disabled in public demo mode.');
    const body = z.object({ version: z.number().int().positive() }).strict().parse(req.body);
    const result = await recordedAsyncMutation(
      db,
      res.locals.user,
      req.method + ' ' + req.path,
      req.body,
      req.get('Idempotency-Key'),
      async () =>
        refreshFiberPaymentStatus(db, req.params.id as string, res.locals.user, body.version),
    );
    res.json(result);
  });
  const mutate = async (req: Request, res: Response, perform: () => unknown) =>
    res.json(
      await recordedMutation(
        db,
        res.locals.user,
        req.method + ' ' + req.path,
        req.body,
        req.get('Idempotency-Key'),
        perform,
      ),
    );
  app.get('/api/references/:kind', (req, res) => {
    const kind = z.enum(['orders', 'payments']).parse(req.params.kind);
    res.json({
      reference: suggestedReference(db, kind, resolveDataset(req.query.dataset)),
    });
  });
  app.get('/api/orders/:id/preparation', (req, res) =>
    res.json(
      paymentPreparation(
        db,
        req.params.id as string,
        z.enum(['incoming', 'outgoing']).parse(req.query.direction),
        resolveDataset(req.query.dataset),
      ),
    ),
  );
  app.post('/api/parties', requireRole('admin', 'finance'), async (req, res) => {
    assertDemoDataset(req.body);
    res.status(201);
    await mutate(req, res, () => saveParty(db, req.body, res.locals.user));
  });
  app.put('/api/parties/:id', requireRole('admin', 'finance'), async (req, res) => {
    assertDemoDataset(req.body);
    await mutate(req, res, () => saveParty(db, req.body, res.locals.user, req.params.id as string));
  });
  app.post('/api/orders', requireRole('admin', 'finance'), async (req, res) => {
    assertDemoDataset(req.body);
    res.status(201);
    await mutate(req, res, () => saveOrder(db, req.body, res.locals.user));
  });
  app.put('/api/orders/:id', requireRole('admin', 'finance'), async (req, res) => {
    assertDemoDataset(req.body);
    await mutate(req, res, () => saveOrder(db, req.body, res.locals.user, req.params.id as string));
  });
  app.post('/api/payments', requireRole('admin', 'finance'), async (req, res) => {
    assertDemoDataset(req.body);
    res.status(201);
    await mutate(req, res, () => createPayment(db, req.body, res.locals.user));
  });
  app.post(
    '/api/payments/:id/transition',
    async (req, res) =>
      await mutate(req, res, () =>
        transitionPayment(db, req.params.id as string, req.body, res.locals.user),
      ),
  );
  app.put(
    '/api/payments/:id/reconciliation',
    requireRole('admin', 'finance'),
    async (req, res) =>
      await mutate(req, res, () =>
        reconcilePayment(db, req.params.id as string, req.body, res.locals.user),
      ),
  );
  app.post(
    '/api/payments/:id/review',
    requireRole('admin', 'finance'),
    async (req, res) =>
      await mutate(req, res, () =>
        reviewPayment(db, req.params.id as string, req.body, res.locals.user),
      ),
  );
  app.post(
    '/api/payments/:id/replacement',
    requireRole('admin', 'finance'),
    async (req, res) =>
      await mutate(req, res, () =>
        replaceFailedPayment(db, req.params.id as string, req.body, res.locals.user),
      ),
  );
  app.get('/api/users', requireRole('admin'), (_req, res) =>
    res.json(db.prepare('SELECT id,name,email,role FROM users ORDER BY name').all()),
  );
  app.post('/api/users', requireRole('admin'), async (req, res) => {
    if (demoMode) throw new AppError(403, 'Account creation is disabled in public demo mode.');
    const { password, ...data } = accountSchema.parse(req.body);
    const user = { id: randomUUID(), ...data };
    insert(db, 'users', { ...user, passwordHash: await passwordHash(password) });
    res.status(201).json(user);
  });
  app.put('/api/settings/stages', requireRole('admin'), (req, res) => {
    if (demoMode)
      throw new AppError(403, 'Workspace stage settings cannot be changed in public demo mode.');
    const { stages } = z
      .object({
        stages: z
          .array(z.string().trim().min(1).max(80))
          .min(2)
          .max(20)
          .refine((a) => new Set(a).size === a.length, 'Stages must be unique.'),
      })
      .parse(req.body);
    transaction(db, () => {
      const used = db
        .prepare('SELECT DISTINCT stage FROM orders')
        .all()
        .map((r) => r.stage as string);
      if (used.some((s) => !stages.includes(s)))
        throw new AppError(409, 'Move orders out of a stage before removing or renaming it.');
      db.prepare("UPDATE settings SET value=? WHERE key='stages'").run(JSON.stringify(stages));
      for (const source of ['live', 'demo'] as const)
        audit(
          db,
          'workspace',
          (res.locals.user as User).name,
          'Order stages updated',
          stages.join(' → '),
          source,
        );
    });
    res.json({ stages });
  });
  app.post('/api/demo', requireRole('admin'), (_req, res) =>
    res.json({ imported: seedDemo(db, res.locals.user) }),
  );
  app.use('/api', (_req, _res, next) => next(new AppError(404, 'API route not found.')));
  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Check the highlighted information. Your entries have been kept.',
        fields: Object.fromEntries(error.issues.map((i) => [i.path.join('.'), i.message])),
      });
      return;
    }
    if (error instanceof AppError) {
      res.status(error.status).json({ error: error.message, fields: error.fields });
      return;
    }
    if (String(error.message).includes('UNIQUE constraint failed')) {
      res.status(409).json({
        error:
          'That reference or email already exists. Open the existing record or use a different reference.',
        fields: {
          reference: 'This reference is already used.',
          email: 'Check whether this email is already registered.',
        },
      });
      return;
    }
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({ error: 'Invalid JSON body.' });
      return;
    }
    console.error('Request failed:', error);
    res.status(500).json({
      error:
        'We could not confirm whether this change was saved. Check the record before trying again; resubmitting the same information will not create another action.',
    });
  };
  app.use(handleError);
  return app;
}
