import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_STAGES,
  outstanding,
  reconcile,
  summarize,
  type Payment,
  type User,
} from '../shared/domain.js';
import { getRecord, insert, openDatabase, snapshot, type DB } from '../server/database.js';
import {
  createPayment,
  reconcilePayment,
  saveOrder,
  saveParty,
  transitionPayment,
} from '../server/service.js';
import { seedDemo } from '../server/seed.js';

const user: User = {
  id: 'test-finance',
  name: 'Test finance operator',
  email: 'fee-test@example.com',
  role: 'admin',
};
function fixture(direction: Payment['direction']) {
  const db = openDatabase(':memory:');
  insert(db, 'users', { ...user, passwordHash: 'test-fixture-not-a-login' });
  const contact = (kind: 'client' | 'supplier') =>
    saveParty(
      db,
      {
        kind,
        name: `Test ${kind}`,
        country: 'Kenya',
        currency: 'USD',
        currencies: ['USD'],
        methods: ['bank_transfer'],
        dataset: 'live',
      },
      user,
    );
  const client = contact('client');
  const supplier = contact('supplier');
  const order = saveOrder(
    db,
    {
      reference: 'FEE-ORDER',
      description: 'Fee responsibility regression',
      clientId: client.id,
      supplierId: supplier.id,
      clientCurrency: 'USD',
      supplierCurrency: 'USD',
      clientQuote: '1000',
      supplierQuote: '1000',
      expectedDate: '2020-02-01',
      stage: DEFAULT_STAGES[0],
      dataset: 'live',
    },
    user,
  );
  let payment = createPayment(
    db,
    {
      confirmObligation: true,
      reference: 'FEE-PAYMENT',
      orderId: order.id,
      direction,
      currency: 'USD',
      settlementCurrency: 'USD',
      method: 'bank_transfer',
      expected: '1000',
      dueDate: '2020-02-01',
      requestedAt: '2020-01-01T00:00:00.000Z',
      fxRate: '1',
      dataset: 'live',
    },
    user,
  );
  for (const [status, amount] of [
    ['awaiting_approval', null],
    ['approved', null],
    ['initiated', '1000'],
    ['received', '755'],
    ['available', '755'],
  ] as const) {
    payment = transitionPayment(
      db,
      payment.id,
      {
        status,
        confirmed: true,
        version: payment.version,
        occurredAt: '2020-01-02T00:00:00.000Z',
        transactionRef: 'FICTIONAL-REF',
        ...(amount ? { amount } : {}),
      },
      user,
    );
  }
  return { db, payment };
}
const reconciliation = (p: Payment, overrides = {}) => ({
  version: p.version,
  bankFee: '245',
  intermediaryFee: '0',
  otherFee: '0',
  fxCost: '0',
  deductedFee: '245',
  feeResponsibility: 'unconfirmed',
  feeAgreementNote: '',
  recipientFee: '0',
  fxRate: '1',
  initiated: '1000',
  received: '755',
  usable: '755',
  reason: 'Reconciled against a fictional bank statement.',
  ...overrides,
});

for (const direction of ['incoming', 'outgoing'] as const) {
  test(`${direction}: recorded fee responsibility determines the obligation, not the bank deduction`, () => {
    const fixtureData = fixture(direction);
    const db = fixtureData.db;
    let payment = fixtureData.payment;
    try {
      payment = reconcilePayment(db, payment.id, reconciliation(payment), user);
      assert.equal(outstanding(payment), 24500);
      assert.equal(reconcile(payment).receivedDifference, 0);
      assert.equal(reconcile(payment).feeReviewRequired, true);
      assert.equal(reconcile(payment).hasDiscrepancy, true);
      assert.equal(summarize([payment]).currencies[0][direction], 24500);
      const policy = (responsibility: string, recipientFee = '0') => {
        payment = reconcilePayment(
          db,
          payment.id,
          reconciliation(payment, {
            feeResponsibility: responsibility,
            recipientFee,
            feeAgreementNote: 'Agreed in fictional contract clause 4, dated 2020-01-01.',
          }),
          user,
        );
      };
      policy('sender');
      assert.equal(outstanding(payment), 24500);
      assert.equal(reconcile(payment).feeReviewRequired, false);
      assert.equal(reconcile(payment).hasDiscrepancy, true);
      policy('recipient');
      assert.equal(outstanding(payment), 0);
      assert.equal(payment.recipientFeeMinor, 24500);
      assert.equal(reconcile(payment).hasDiscrepancy, false);
      policy('shared', '100');
      assert.equal(outstanding(payment), 14500);
      assert.equal(reconcile(payment).feeCredit, 10000);
      assert.equal(getRecord<Payment>(db, 'payments', payment.id).recipientFeeMinor, 10000);
      const event = snapshot(db, 'live').events.find(
        (e) => e.entityId === payment.id && e.action === 'Reconciliation updated',
      )!;
      const details = JSON.parse(event.detail);
      assert.equal(event.actor, user.name);
      assert.equal(details.before.feeResponsibility, 'recipient');
      assert.equal(details.changes.feeResponsibility, 'shared');
      assert.equal(details.changes.recipientFeeMinor, 10000);
    } finally {
      db.close();
    }
  });
}

test('unsupported fee allocations and stale updates cannot silently reduce an obligation', () => {
  const { db, payment } = fixture('outgoing');
  const reject = (overrides: object) =>
    assert.throws(() => reconcilePayment(db, payment.id, reconciliation(payment, overrides), user));
  try {
    reject({ feeResponsibility: 'recipient', feeAgreementNote: '' });
    reject({
      feeResponsibility: 'sender',
      feeAgreementNote: 'Recorded contract terms.',
      recipientFee: '100',
    });
    for (const share of ['-1', '0', '245', '246', '1.001'])
      reject({
        feeResponsibility: 'shared',
        feeAgreementNote: 'Recorded contract terms.',
        recipientFee: share,
      });
    assert.equal(getRecord<Payment>(db, 'payments', payment.id).version, payment.version);
    assert.equal(
      snapshot(db, 'live').events.filter((e) => e.action === 'Reconciliation updated').length,
      0,
    );
    const saved = reconcilePayment(db, payment.id, reconciliation(payment), user);
    reject({ feeResponsibility: 'recipient', feeAgreementNote: 'Recorded contract terms.' });
    assert.equal(getRecord<Payment>(db, 'payments', saved.id).feeResponsibility, 'unconfirmed');
    assert.equal(outstanding(saved), 24500);
  } finally {
    db.close();
  }
});

test('covering sender-borne fees by sending extra discharges the full obligation', () => {
  const { db, payment } = fixture('outgoing');
  try {
    const saved = reconcilePayment(
      db,
      payment.id,
      reconciliation(payment, {
        feeResponsibility: 'sender',
        feeAgreementNote: 'Sender guarantees 1000 net under the signed terms.',
        initiated: '1245',
        received: '1000',
        usable: '1000',
      }),
      user,
    );
    assert.equal(outstanding(saved), 0);
    assert.equal(reconcile(saved).predicted, 100000);
    assert.equal(reconcile(saved).receivedDifference, 0);
  } finally {
    db.close();
  }
});

test('version 1 records migrate conservatively and keep observations and audit history', () => {
  const directory = mkdtempSync(join(tmpdir(), 'akeenah-fees-'));
  const path = join(directory, 'legacy.sqlite');
  let db: DB | undefined;
  try {
    db = openDatabase(path);
    insert(db, 'users', { ...user, passwordHash: 'test-fixture-not-a-login' });
    seedDemo(db, user);
    const p = snapshot(db, 'demo').payments.find(
      (p) => p.direction === 'outgoing' && p.currency === 'USD',
    )!;
    // Restore the exact v1 payment-column layout before opening it with the v2 application.
    db.exec(`ALTER TABLE payments DROP COLUMN feeResponsibility;
      ALTER TABLE payments DROP COLUMN recipientFeeMinor;
      ALTER TABLE payments DROP COLUMN feeAgreementNote;
      ALTER TABLE payments DROP COLUMN knownFees;
      ALTER TABLE payments DROP COLUMN obligationConfirmedAt;
      ALTER TABLE payments DROP COLUMN outcomeUncertain;
      ALTER TABLE payments DROP COLUMN failureVerified;
      ALTER TABLE payments DROP COLUMN reviewNote;
      ALTER TABLE payments DROP COLUMN replacesPaymentId;
      ALTER TABLE orders DROP COLUMN clientQuoteKnown;
      ALTER TABLE orders DROP COLUMN supplierQuoteKnown;
      DROP TABLE mutation_requests;
      DELETE FROM schema_version WHERE version >= 2;`);
    db.prepare(
      "UPDATE payments SET status='available', expectedMinor=100000, initiatedMinor=100000, receivedMinor=75500, usableMinor=75500, bankFeeMinor=24500, intermediaryFeeMinor=0, otherFeeMinor=0, deductedFeeMinor=24500, fxRate='1' WHERE id=?",
    ).run(p.id);
    const eventsBefore = db.prepare('SELECT count(*) n FROM events').get()!.n;
    db.close();
    db = undefined;
    db = openDatabase(path);
    const migrated = getRecord<Payment>(db, 'payments', p.id);
    assert.equal(migrated.feeResponsibility, 'unconfirmed');
    assert.equal(migrated.feeAgreementNote, '');
    assert.equal(migrated.recipientFeeMinor, 0);
    assert.equal(migrated.version, p.version + 3);
    assert.equal(migrated.receivedMinor, 75500);
    assert.equal(migrated.bankFeeMinor, 24500);
    assert.equal(outstanding(migrated), 24500);
    assert.equal(reconcile(migrated).feeReviewRequired, true);
    assert.equal(db.prepare('SELECT count(*) n FROM events').get()!.n, eventsBefore);
    const version = migrated.version;
    db.close();
    db = openDatabase(path);
    assert.equal(
      getRecord<Payment>(db, 'payments', p.id).version,
      version,
      'Restart must not repeat the migration.',
    );
    assert.equal(db.prepare('SELECT max(version) version FROM schema_version').get()!.version, 4);
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
