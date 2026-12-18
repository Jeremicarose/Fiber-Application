import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  COST_STEPS,
  parseUSD,
  sampleComparison,
  type Comparison,
  type FiberObservation,
  type RouteEstimate,
} from '../shared/comparison.js';
import { AppError, audit, transaction, type DB } from './database.js';
import type { User } from '../shared/domain.js';

// Additive, isolated demo tables. No live obligation is created or settled here.
export function initializeComparison(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS supplier_comparisons (
    id TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS fiber_demo_observations (
    id TEXT PRIMARY KEY, comparisonId TEXT NOT NULL REFERENCES supplier_comparisons(id),
    checkedAt TEXT NOT NULL, payload TEXT NOT NULL
  );`);
}
export function readComparison(db: DB): Comparison | null {
  const row = db
    .prepare("SELECT payload FROM supplier_comparisons WHERE id='single-supplier-demo'")
    .get();
  return row ? JSON.parse(row.payload as string) : null;
}
export function createComparison(db: DB, user: User): Comparison {
  return transaction(db, () => {
    const existing = readComparison(db);
    if (existing) return existing;
    const comparison = sampleComparison('single-supplier-demo', new Date().toISOString());
    db.prepare('INSERT INTO supplier_comparisons VALUES (?,?,?)').run(
      comparison.id,
      1,
      JSON.stringify(comparison),
    );
    audit(
      db,
      comparison.id,
      user.name,
      'Supplier demo created',
      'Fictional USD 9,800 scenario. No funds sent. Bank costs and timing are assumptions.',
      'demo',
    );
    return comparison;
  });
}
const evidence = z.string().trim().max(1500);
const inputEstimate = z
  .object({
    amount: z
      .string()
      .regex(/^\d{1,9}(?:\.\d{1,2})?$/)
      .nullable(),
    note: evidence,
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.amount !== null && v.note.length < 10)
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Explain this estimate, including a zero amount, in at least 10 characters.',
      });
  });
const routeSchema = z
  .object({
    costs: z
      .object(
        Object.fromEntries(COST_STEPS.map(({ id }) => [id, inputEstimate])) as Record<
          (typeof COST_STEPS)[number]['id'],
          typeof inputEstimate
        >,
      )
      .strict(),
    hoursToUsable: inputEstimate,
    usableUSD: inputEstimate,
    receiptReference: z.string().trim().max(200),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.hoursToUsable.amount !== null && Number(r.hoursToUsable.amount) > 8760)
      ctx.addIssue({
        code: 'custom',
        path: ['hoursToUsable'],
        message: 'Use an estimate of at most one year.',
      });
    if (r.usableUSD.amount !== null && r.receiptReference.length < 5)
      ctx.addIssue({
        code: 'custom',
        path: ['receiptReference'],
        message: 'Add a clearly fictional reference for this simulated receipt.',
      });
  });
const comparisonSchema = z
  .object({
    version: z.number().int().positive(),
    bank: routeSchema,
    fiber: routeSchema,
    supplierNeeds: z.enum(['bank_usd', 'digital_asset']),
    supplierAssumption: z.string().trim().min(10).max(1500),
  })
  .strict();
function parseRoute(route: z.infer<typeof routeSchema>): RouteEstimate {
  return {
    costs: Object.fromEntries(
      COST_STEPS.map(({ id }) => [
        id,
        { value: parseUSD(route.costs[id].amount), note: route.costs[id].note },
      ]),
    ) as RouteEstimate['costs'],
    hoursToUsable: {
      value: route.hoursToUsable.amount === null ? null : Number(route.hoursToUsable.amount),
      note: route.hoursToUsable.note,
    },
    usableUSD: { value: parseUSD(route.usableUSD.amount), note: route.usableUSD.note },
    receiptReference: route.receiptReference,
  };
}
export function saveComparison(db: DB, input: unknown, user: User) {
  const data = comparisonSchema.parse(input);
  return transaction(db, () => {
    const previous = readComparison(db);
    if (!previous) throw new AppError(404, 'Create the fictional example first.');
    const next: Comparison = {
      ...previous,
      bank: parseRoute(data.bank),
      fiber: parseRoute(data.fiber),
      supplierNeeds: data.supplierNeeds,
      supplierAssumption: data.supplierAssumption,
      version: previous.version + 1,
      updatedAt: new Date().toISOString(),
    };
    const result = db
      .prepare('UPDATE supplier_comparisons SET version=?, payload=? WHERE id=? AND version=?')
      .run(next.version, JSON.stringify(next), next.id, data.version);
    if (!result.changes)
      throw new AppError(409, 'Another employee changed this comparison. Reload it before saving.');
    audit(
      db,
      next.id,
      user.name,
      'Demo estimates updated',
      JSON.stringify({
        before: previous,
        after: next,
        evidence: 'All route values remain estimates or simulated observations.',
      }),
      'demo',
    );
    return next;
  });
}
export function observations(db: DB): FiberObservation[] {
  return db
    .prepare(
      'SELECT payload FROM fiber_demo_observations ORDER BY checkedAt DESC, rowid DESC LIMIT 20',
    )
    .all()
    .map((row) => JSON.parse(row.payload as string));
}
export function saveObservation(db: DB, input: Omit<FiberObservation, 'id'>, user: User) {
  return transaction(db, () => {
    const comparison = readComparison(db);
    if (!comparison) throw new AppError(404, 'Create the fictional example first.');
    const observation = { ...input, id: randomUUID() };
    db.prepare('INSERT INTO fiber_demo_observations VALUES (?,?,?,?)').run(
      observation.id,
      comparison.id,
      observation.checkedAt,
      JSON.stringify(observation),
    );
    audit(
      db,
      comparison.id,
      user.name,
      'Testnet status checked',
      JSON.stringify(observation),
      'demo',
    );
    return observation;
  });
}
