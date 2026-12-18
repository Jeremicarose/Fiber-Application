import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  CURRENCIES,
  DEFAULT_STAGES,
  FEE_FIELDS,
  type AuditEvent,
  type Currency,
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
      version INTEGER NOT NULL DEFAULT 1, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
      fiberPaymentHash TEXT, fiberAsset TEXT, fiberNetwork TEXT, fiberAmountUnits TEXT,
      fiberSenderStatus TEXT, fiberRecipientStatus TEXT, fiberFeeUnits TEXT,
      fiberSenderNodeId TEXT, fiberRecipientNodeId TEXT, fiberCheckedAt TEXT,
      fiberLastError TEXT, fiberExecutionState TEXT NOT NULL DEFAULT 'none',
      UNIQUE(dataset, reference)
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
  // Version 2 preserves observations, but never infers who agreed to bear fees.
  transaction(db, () => {
    const version = db.prepare('SELECT max(version) version FROM schema_version').get()!
      .version as number;
    if (version > 4) throw new Error('This database requires a newer version of Akeenah Flow.');
    if (version < 2) {
      db.exec(`
        ALTER TABLE payments ADD COLUMN feeResponsibility TEXT NOT NULL DEFAULT 'unconfirmed'
          CHECK(feeResponsibility IN ('unconfirmed','sender','recipient','shared'));
        ALTER TABLE payments ADD COLUMN recipientFeeMinor INTEGER NOT NULL DEFAULT 0 CHECK(recipientFeeMinor >= 0);
        ALTER TABLE payments ADD COLUMN feeAgreementNote TEXT NOT NULL DEFAULT '';
        UPDATE payments SET version = version + 1;
        INSERT INTO schema_version VALUES (2);
      `);
    }
  });
  transaction(db, () => {
    const version = db.prepare('SELECT max(version) version FROM schema_version').get()!
      .version as number;
    if (version < 3) {
      db.exec(`
        ALTER TABLE orders ADD COLUMN clientQuoteKnown INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE orders ADD COLUMN supplierQuoteKnown INTEGER NOT NULL DEFAULT 1;
        UPDATE orders SET clientQuoteKnown=(clientQuoteMinor>0), supplierQuoteKnown=(supplierQuoteMinor>0);
        ALTER TABLE payments ADD COLUMN knownFees TEXT NOT NULL DEFAULT '[]';
        ALTER TABLE payments ADD COLUMN obligationConfirmedAt TEXT;
        ALTER TABLE payments ADD COLUMN outcomeUncertain INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE payments ADD COLUMN failureVerified INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE payments ADD COLUMN reviewNote TEXT NOT NULL DEFAULT '';
        ALTER TABLE payments ADD COLUMN replacesPaymentId TEXT REFERENCES payments(id);
        UPDATE payments SET outcomeUncertain=1 WHERE status='failed';
        CREATE TABLE mutation_requests (
          actorId TEXT NOT NULL REFERENCES users(id), requestKey TEXT NOT NULL, fingerprint TEXT NOT NULL,
          result TEXT NOT NULL, createdAt TEXT NOT NULL, PRIMARY KEY(actorId,requestKey)
        );
        UPDATE orders SET version=version+1;
        UPDATE payments SET version=version+1;
        INSERT INTO schema_version VALUES (3);
      `);
      for (const row of db.prepare('SELECT * FROM payments').all()) {
        const known = FEE_FIELDS.filter((field) => Number(row[field]) > 0);
        db.prepare('UPDATE payments SET knownFees=? WHERE id=?').run(
          JSON.stringify(known),
          row.id as string,
        );
      }
    }
  });

  transaction(db, () => {
    const version = db.prepare('SELECT max(version) version FROM schema_version').get()!
      .version as number;
    if (version < 4) {
      const cols = new Set(
        (db.prepare(`PRAGMA table_info(payments)`).all() as Array<{ name: string }>).map(
          (c) => c.name,
        ),
      );
      const add = (name: string, sql: string) => {
        if (!cols.has(name)) db.exec(sql);
      };
      add('fiberPaymentHash', 'ALTER TABLE payments ADD COLUMN fiberPaymentHash TEXT');
      add('fiberAsset', 'ALTER TABLE payments ADD COLUMN fiberAsset TEXT');
      add('fiberNetwork', 'ALTER TABLE payments ADD COLUMN fiberNetwork TEXT');
      add('fiberAmountUnits', 'ALTER TABLE payments ADD COLUMN fiberAmountUnits TEXT');
      add('fiberSenderStatus', 'ALTER TABLE payments ADD COLUMN fiberSenderStatus TEXT');
      add('fiberRecipientStatus', 'ALTER TABLE payments ADD COLUMN fiberRecipientStatus TEXT');
      add('fiberFeeUnits', 'ALTER TABLE payments ADD COLUMN fiberFeeUnits TEXT');
      add('fiberSenderNodeId', 'ALTER TABLE payments ADD COLUMN fiberSenderNodeId TEXT');
      add('fiberRecipientNodeId', 'ALTER TABLE payments ADD COLUMN fiberRecipientNodeId TEXT');
      add('fiberCheckedAt', 'ALTER TABLE payments ADD COLUMN fiberCheckedAt TEXT');
      add('fiberLastError', 'ALTER TABLE payments ADD COLUMN fiberLastError TEXT');
      add(
        'fiberExecutionState',
        `ALTER TABLE payments ADD COLUMN fiberExecutionState TEXT NOT NULL DEFAULT 'none'`,
      );
      db.exec(`UPDATE payments SET version=version+1; INSERT INTO schema_version VALUES (4);`);
    }
  });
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
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}
const transactionDepth = new WeakMap<DB, number>();
export function transaction<T>(db: DB, fn: () => T): T {
  const depth = transactionDepth.get(db) || 0;
  const savepoint = `nested_${depth}`;
  db.exec(depth ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE');
  transactionDepth.set(db, depth + 1);
  try {
    const result = fn();
    db.exec(depth ? `RELEASE SAVEPOINT ${savepoint}` : 'COMMIT');
    return result;
  } catch (error) {
    db.exec(depth ? `ROLLBACK TO SAVEPOINT ${savepoint}` : 'ROLLBACK');
    if (depth) db.exec(`RELEASE SAVEPOINT ${savepoint}`);
    throw error;
  } finally {
    transactionDepth.set(db, depth);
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
  const validCurrency = (value: unknown): value is Currency =>
    typeof value === 'string' && CURRENCIES.includes(value as Currency);
  let currencies: unknown;
  try {
    currencies = JSON.parse(row.currencies as string);
  } catch {
    currencies = [];
  }
  return {
    ...row,
    // Reading an incomplete legacy record must not guess USD or mutate stored data.
    currency: validCurrency(row.currency) ? row.currency : null,
    currencies: Array.isArray(currencies) ? [...new Set(currencies.filter(validCurrency))] : [],
    methods: JSON.parse(row.methods as string),
    acceptsDigital: !!row.acceptsDigital,
    canUseDigital: !!row.canUseDigital,
  } as unknown as Party;
}
export function paymentRecord(row: Record<string, unknown>): Payment {
  return {
    ...row,
    knownFees: JSON.parse((row.knownFees as string) || '[]'),
    outcomeUncertain: !!row.outcomeUncertain,
    failureVerified: !!row.failureVerified,
    fiberPaymentHash: (row.fiberPaymentHash as string | null) ?? null,
    fiberAsset: (row.fiberAsset as string | null) ?? null,
    fiberNetwork: (row.fiberNetwork as string | null) ?? null,
    fiberAmountUnits: (row.fiberAmountUnits as string | null) ?? null,
    fiberSenderStatus: (row.fiberSenderStatus as string | null) ?? null,
    fiberRecipientStatus: (row.fiberRecipientStatus as string | null) ?? null,
    fiberFeeUnits: (row.fiberFeeUnits as string | null) ?? null,
    fiberSenderNodeId: (row.fiberSenderNodeId as string | null) ?? null,
    fiberRecipientNodeId: (row.fiberRecipientNodeId as string | null) ?? null,
    fiberCheckedAt: (row.fiberCheckedAt as string | null) ?? null,
    fiberLastError: (row.fiberLastError as string | null) ?? null,
    fiberExecutionState: ((row.fiberExecutionState as string | null) ??
      'none') as Payment['fiberExecutionState'],
  } as unknown as Payment;
}
export function orderRecord(row: Record<string, unknown>): Order {
  return {
    ...row,
    clientQuoteKnown: !!row.clientQuoteKnown,
    supplierQuoteKnown: !!row.supplierQuoteKnown,
  } as unknown as Order;
}
export function assertVersion(record: { version: number }, version: number) {
  if (record.version !== version)
    throw new AppError(
      409,
      'Another employee changed this record. Your entries are still here. Review the latest record before applying them.',
    );
}
export function getRecord<T>(db: DB, table: 'parties' | 'orders' | 'payments', id: string): T {
  const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!row) throw new AppError(404, 'Record not found.');
  return (
    table === 'parties' ? party(row) : table === 'payments' ? paymentRecord(row) : orderRecord(row)
  ) as T;
}
export function stages(db: DB): string[] {
  return JSON.parse(
    db.prepare("SELECT value FROM settings WHERE key = 'stages'").get()!.value as string,
  );
}
export function snapshot(db: DB, dataset: Dataset) {
  const plain = <T>(rows: unknown[]) => rows.map((r) => ({ ...(r as object) })) as T[];
  return {
    dataset,
    parties: plain(
      db.prepare('SELECT * FROM parties WHERE dataset = ? ORDER BY name').all(dataset),
    ).map((r) => party(r as Record<string, unknown>)),
    orders: plain(
      db.prepare('SELECT * FROM orders WHERE dataset = ? ORDER BY createdAt DESC').all(dataset),
    ).map((r) => orderRecord(r as Record<string, unknown>)),
    payments: plain(
      db.prepare('SELECT * FROM payments WHERE dataset = ? ORDER BY updatedAt DESC').all(dataset),
    ).map((r) => paymentRecord(r as Record<string, unknown>)),
    events: plain(
      db
        .prepare('SELECT * FROM events WHERE dataset = ? ORDER BY recordedAt DESC, rowid DESC')
        .all(dataset),
    ) as unknown as AuditEvent[],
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
