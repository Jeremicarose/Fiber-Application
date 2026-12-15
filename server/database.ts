import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_STAGES,
  type AuditEvent,
  type Dataset,
  type Order,
  type Party,
  type Payment,
} from '../shared/domain.js';

export function openDatabase(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY);
    INSERT OR IGNORE INTO schema_version VALUES (1);
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      passwordHash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','finance','approver'))
    );
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expiresAt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS parties (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('client','supplier')), name TEXT NOT NULL,
      contactName TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, country TEXT NOT NULL,
      currency TEXT NOT NULL, currencies TEXT NOT NULL, methods TEXT NOT NULL,
      acceptsDigital INTEGER NOT NULL, canUseDigital INTEGER NOT NULL, verificationNote TEXT NOT NULL,
      verifiedAt TEXT, verifiedBy TEXT REFERENCES users(id), dataset TEXT NOT NULL CHECK(dataset IN ('live','demo')),
      version INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, reference TEXT NOT NULL, description TEXT NOT NULL,
      clientId TEXT NOT NULL REFERENCES parties(id), supplierId TEXT NOT NULL REFERENCES parties(id),
      clientCurrency TEXT NOT NULL, supplierCurrency TEXT NOT NULL,
      clientQuoteMinor INTEGER NOT NULL CHECK(clientQuoteMinor >= 0), supplierQuoteMinor INTEGER NOT NULL CHECK(supplierQuoteMinor >= 0),
      expectedDate TEXT NOT NULL, stage TEXT NOT NULL, notes TEXT NOT NULL,
      dataset TEXT NOT NULL CHECK(dataset IN ('live','demo')), version INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL,
      UNIQUE(dataset, reference)
    );
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY, reference TEXT NOT NULL, orderId TEXT NOT NULL REFERENCES orders(id), partyId TEXT NOT NULL REFERENCES parties(id),
      direction TEXT NOT NULL CHECK(direction IN ('incoming','outgoing')), currency TEXT NOT NULL, settlementCurrency TEXT NOT NULL,
      method TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','awaiting_approval','approved','initiated','processing','received','available','failed','cancelled')),
      expectedMinor INTEGER NOT NULL CHECK(expectedMinor > 0), initiatedMinor INTEGER CHECK(initiatedMinor >= 0),
      receivedMinor INTEGER CHECK(receivedMinor >= 0), usableMinor INTEGER CHECK(usableMinor >= 0),
      bankFeeMinor INTEGER NOT NULL CHECK(bankFeeMinor >= 0), intermediaryFeeMinor INTEGER NOT NULL CHECK(intermediaryFeeMinor >= 0),
      fxCostMinor INTEGER NOT NULL CHECK(fxCostMinor >= 0), otherFeeMinor INTEGER NOT NULL CHECK(otherFeeMinor >= 0),
      deductedFeeMinor INTEGER NOT NULL CHECK(deductedFeeMinor >= 0), fxRate TEXT NOT NULL,
      dueDate TEXT NOT NULL, requestedAt TEXT NOT NULL, approvedAt TEXT, initiatedAt TEXT, receivedAt TEXT, usableAt TEXT,
      transactionRef TEXT NOT NULL, notes TEXT NOT NULL, dataset TEXT NOT NULL CHECK(dataset IN ('live','demo')),
      version INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, UNIQUE(dataset, reference)
    );
    CREATE INDEX IF NOT EXISTS payments_order ON payments(orderId);
    CREATE INDEX IF NOT EXISTS payments_dataset ON payments(dataset, dueDate);
    CREATE INDEX IF NOT EXISTS orders_dataset ON orders(dataset);
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, entityId TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      detail TEXT NOT NULL, occurredAt TEXT NOT NULL, recordedAt TEXT NOT NULL, dataset TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS events_entity ON events(entityId, recordedAt);
  `);
  db.prepare('INSERT OR IGNORE INTO settings VALUES (?, ?)').run(
    'stages',
    JSON.stringify(DEFAULT_STAGES),
  );
  return db;
}
export type DB = ReturnType<typeof openDatabase>;
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function transaction<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
export function insert(
  db: DB,
  table: 'users' | 'parties' | 'orders' | 'payments' | 'events',
  data: object,
) {
  const entries = Object.entries(data);
  const values = entries.map(([, value]) =>
    typeof value === 'boolean'
      ? Number(value)
      : Array.isArray(value)
        ? JSON.stringify(value)
        : value,
  );
  db.prepare(
    `INSERT INTO ${table} (${entries.map(([key]) => key).join(',')}) VALUES (${entries.map(() => '?').join(',')})`,
  ).run(...values);
}
export function update(
  db: DB,
  table: 'parties' | 'orders' | 'payments',
  id: string,
  version: number,
  fields: object,
) {
  const entries = Object.entries(fields);
  const values = entries.map(([, value]) =>
    typeof value === 'boolean'
      ? Number(value)
      : Array.isArray(value)
        ? JSON.stringify(value)
        : value,
  );
  const result = db
    .prepare(
      `UPDATE ${table} SET ${entries.map(([key]) => `${key} = ?`).join(',')}, version = version + 1 WHERE id = ? AND version = ?`,
    )
    .run(...values, id, version);
  if (result.changes !== 1)
    throw new AppError(409, 'This record changed in another session. Refresh it before saving.');
}
export function party(row: Record<string, unknown>): Party {
  return {
    ...row,
    currencies: JSON.parse(row.currencies as string),
    methods: JSON.parse(row.methods as string),
    acceptsDigital: !!row.acceptsDigital,
    canUseDigital: !!row.canUseDigital,
  } as unknown as Party;
}
export function getRecord<T>(db: DB, table: 'parties' | 'orders' | 'payments', id: string): T {
  const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!row) throw new AppError(404, 'Record not found.');
  return (table === 'parties' ? party(row) : row) as T;
}
export function stages(db: DB): string[] {
  return JSON.parse(
    db.prepare("SELECT value FROM settings WHERE key = 'stages'").get()!.value as string,
  );
}
export function snapshot(db: DB, dataset: Dataset) {
  return {
    dataset,
    parties: db
      .prepare('SELECT * FROM parties WHERE dataset = ? ORDER BY name')
      .all(dataset)
      .map(party),
    orders: db
      .prepare('SELECT * FROM orders WHERE dataset = ? ORDER BY createdAt DESC')
      .all(dataset) as unknown as Order[],
    payments: db
      .prepare('SELECT * FROM payments WHERE dataset = ? ORDER BY updatedAt DESC')
      .all(dataset) as unknown as Payment[],
    events: db
      .prepare('SELECT * FROM events WHERE dataset = ? ORDER BY recordedAt DESC, rowid DESC')
      .all(dataset) as unknown as AuditEvent[],
    stages: stages(db),
  };
}
export function audit(
  db: DB,
  entityId: string,
  actor: string,
  action: string,
  detail: string,
  dataset: Dataset,
  occurredAt = new Date().toISOString(),
) {
  insert(db, 'events', {
    id: randomUUID(),
    entityId,
    actor,
    action,
    detail,
    dataset,
    occurredAt,
    recordedAt: new Date().toISOString(),
  });
}
