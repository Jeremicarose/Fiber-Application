import type { Express } from 'express';
import { z } from 'zod';
import { requireRole } from './auth.js';
import { AppError, type DB } from './database.js';
import {
  createComparison,
  initializeComparison,
  observations,
  readComparison,
  saveComparison,
  saveObservation,
} from './supplier-comparison.js';
import {
  testnetConfig,
  testnetReadiness,
  verifyTestnetPayment,
} from './providers/fiber-testnet.js';

// Mount only after the application's authentication middleware.
export function mountSupplierDemo(app: Express, db: DB) {
  initializeComparison(db);
  const path = '/api/demo/supplier-comparison';
  const checking = new Set<string>();
  app.get(path, (_req, res) =>
    res.json({
      comparison: readComparison(db),
      observations: observations(db),
      readiness: testnetReadiness(),
    }),
  );
  app.post(path, requireRole('admin', 'finance'), (_req, res) =>
    res.json(createComparison(db, res.locals.user)),
  );
  app.put(path, requireRole('admin', 'finance'), (req, res) =>
    res.json(saveComparison(db, req.body, res.locals.user)),
  );
  app.post(`${path}/verify-testnet`, requireRole('admin', 'finance'), async (req, res) => {
    const { paymentHash } = z
      .object({ paymentHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) })
      .strict()
      .parse(req.body);
    if (!readComparison(db)) throw new AppError(404, 'Create the fictional example first.');
    const actor = res.locals.user;
    if (checking.has(actor.id))
      throw new AppError(409, 'A testnet check is already running. Wait for its result.');
    checking.add(actor.id);
    try {
      const observation = await verifyTestnetPayment(paymentHash, testnetConfig());
      res.json(saveObservation(db, observation, actor));
    } finally {
      checking.delete(actor.id);
    }
  });
}
