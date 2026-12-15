import express, { type ErrorRequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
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
} from './service.js';
import { providers } from './providers/index.js';
import { seedDemo } from './seed.js';
export function createApp(
  db: DB,
  options: { origin: string; secure: boolean; production?: boolean },
) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    if (options.production)
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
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
  app.get('/api/auth/setup', (_req, res) =>
    res.json({ needsSetup: !(db.prepare('SELECT count(*) n FROM users').get()!.n as number) }),
  );
  app.post('/api/auth/setup', async (req, res) => {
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
    res.json({ user });
  });
  app.use('/api', auth(db));
  app.get('/api/auth/me', (_req, res) => res.json({ user: res.locals.user }));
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
  app.get('/api/snapshot', (req, res) =>
    res.json(snapshot(db, dataset.parse(req.query.dataset || 'live'))),
  );
  app.get('/api/providers', (_req, res) =>
    res.json(providers.map((p) => ({ id: p.id, ...p.capabilities() }))),
  );
  app.post('/api/providers/:provider/execute', requireRole('admin', 'finance'), (req, _res) => {
    const provider = providers.find((p) => p.id === req.params.provider);
    if (!provider) throw new AppError(404, 'Provider not found.');
    provider.execute();
  });
  app.post('/api/parties', requireRole('admin', 'finance'), (req, res) =>
    res.status(201).json(saveParty(db, req.body, res.locals.user)),
  );
  app.put('/api/parties/:id', requireRole('admin', 'finance'), (req, res) =>
    res.json(saveParty(db, req.body, res.locals.user, req.params.id as string)),
  );
  app.post('/api/orders', requireRole('admin', 'finance'), (req, res) =>
    res.status(201).json(saveOrder(db, req.body, res.locals.user)),
  );
  app.put('/api/orders/:id', requireRole('admin', 'finance'), (req, res) =>
    res.json(saveOrder(db, req.body, res.locals.user, req.params.id as string)),
  );
  app.post('/api/payments', requireRole('admin', 'finance'), (req, res) =>
    res.status(201).json(createPayment(db, req.body, res.locals.user)),
  );
  app.post('/api/payments/:id/transition', (req, res) =>
    res.json(transitionPayment(db, req.params.id as string, req.body, res.locals.user)),
  );
  app.put('/api/payments/:id/reconciliation', requireRole('admin', 'finance'), (req, res) =>
    res.json(reconcilePayment(db, req.params.id as string, req.body, res.locals.user)),
  );
  app.get('/api/users', requireRole('admin'), (_req, res) =>
    res.json(db.prepare('SELECT id,name,email,role FROM users ORDER BY name').all()),
  );
  app.post('/api/users', requireRole('admin'), async (req, res) => {
    const { password, ...data } = accountSchema.parse(req.body);
    const user = { id: randomUUID(), ...data };
    insert(db, 'users', { ...user, passwordHash: await passwordHash(password) });
    res.status(201).json(user);
  });
  app.put('/api/settings/stages', requireRole('admin'), (req, res) => {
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
        error: error.issues.map((i) => `${i.path.join('.') || 'Record'}: ${i.message}`).join(' '),
      });
      return;
    }
    if (error instanceof AppError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    if (String(error.message).includes('UNIQUE constraint failed')) {
      res
        .status(409)
        .json({ error: 'That reference or email already exists. Choose a unique value.' });
      return;
    }
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({ error: 'Invalid JSON body.' });
      return;
    }
    console.error('Request failed:', error);
    res.status(500).json({
      error: 'The server could not save this change. No success has been recorded. Please retry.',
    });
  };
  app.use(handleError);
  return app;
}
