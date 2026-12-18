import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, insert, snapshot } from '../server/database.js';
import { seedDemo } from '../server/seed.js';
import { buildDesk } from '../shared/desk.js';
import {
  outstanding,
  FEE_FIELDS,
  type Payment,
  type Snapshot,
  type User,
} from '../shared/domain.js';

function records(): Snapshot {
  const db = openDatabase(':memory:');
  const user: User = {
    id: 'desk-owner',
    name: 'Desk test owner',
    email: 'desk@example.com',
    role: 'admin',
  };
  try {
    insert(db, 'users', { ...user, passwordHash: 'test-only-not-a-password' });
    seedDemo(db, user);
    return snapshot(db, 'demo');
  } finally {
    db.close();
  }
}
const now = new Date('2026-12-17T12:00:00.000Z');
function withPayment(data: Snapshot, changes: Partial<Payment>) {
  return { ...data, payments: [{ ...data.payments[0], ...changes }] };
}

test('the desk gives approval work to approvers and keeps it in waiting for finance', () => {
  const base = records();
  const data = withPayment(base, {
    status: 'awaiting_approval',
    dueDate: '2026-12-16',
    outcomeUncertain: false,
  });
  const finance = buildDesk(data, 'finance', now);
  const approver = buildDesk(data, 'approver', now);
  assert.equal(finance.items[0].bucket, 'waiting');
  assert.equal(finance.items[0].action, 'view');
  assert.equal(approver.items[0].bucket, 'attention');
  assert.equal(approver.items[0].action, 'payment');
  assert.equal(approver.counts.attention, 1);
  assert.equal(finance.counts.attention, 0);
});
test('a transfer is waiting for receipt without clearing its financial obligation', () => {
  const base = records();
  const data = withPayment(base, {
    status: 'processing',
    dueDate: '2026-12-20',
    outcomeUncertain: false,
    receivedMinor: null,
    usableMinor: null,
    initiatedMinor: 100000,
    expectedMinor: 100000,
    deductedFeeMinor: 0,
    knownFees: [],
  });
  const desk = buildDesk(data, 'finance', now);
  assert.equal(desk.items[0].bucket, 'waiting');
  assert.equal(desk.items[0].reason, 'Waiting for receipt');
  assert.equal(desk.items[0].outstandingMinor, 100000);
  const overdue = buildDesk(withPayment(data, { dueDate: '2026-12-16' }), 'finance', now);
  assert.equal(overdue.items[0].bucket, 'attention');
  assert.equal(overdue.items[0].reason, 'Receipt is overdue');
});
test('the desk sends underpaid or uncertain records to checking and never labels them done', () => {
  const base = records();
  const data = withPayment(base, {
    status: 'available',
    currency: 'USD',
    settlementCurrency: 'USD',
    fxRate: '1',
    expectedMinor: 100000,
    initiatedMinor: 100000,
    receivedMinor: 75500,
    usableMinor: 75500,
    bankFeeMinor: 24500,
    deductedFeeMinor: 24500,
    knownFees: [...FEE_FIELDS],
    feeResponsibility: 'sender',
    feeAgreementNote: 'Sender guarantees the full amount under the contract.',
    outcomeUncertain: false,
  });
  const desk = buildDesk(data, 'finance', now);
  assert.equal(desk.items[0].outstandingMinor, 24500);
  assert.equal(desk.items[0].action, 'reconcile');
  assert.equal(desk.items[0].bucket, 'attention');
  assert.equal(desk.items[0].outstandingMinor, outstanding(data.payments[0]));
  const uncertain = buildDesk(
    withPayment(data, {
      status: 'approved',
      outcomeUncertain: true,
      receivedMinor: null,
      usableMinor: null,
    }),
    'finance',
    now,
  );
  assert.equal(uncertain.items[0].action, 'review');
  assert.equal(uncertain.items[0].bucket, 'attention');
});
test('order case summaries separate currencies and do not turn quotations into debts', () => {
  const data = records();
  const empty = { ...data, payments: [] };
  const before = JSON.stringify(empty);
  const desk = buildDesk(empty, 'admin', now);
  assert.equal(desk.items.length, 0);
  assert.equal(desk.orders[0].incoming.outstanding, 0);
  assert.equal(desk.orders[0].outgoing.outstanding, 0);
  assert.equal(desk.orders[0].incoming.quoted, data.orders[0].clientQuoteMinor);
  assert.equal(desk.orders[0].clientCurrency, data.orders[0].clientCurrency);
  assert.equal(desk.orders[0].supplierCurrency, data.orders[0].supplierCurrency);
  assert.equal(
    JSON.stringify(empty),
    before,
    'Building the desk must never mutate the stored records.',
  );
});
test('fully recorded usable funds may be done, but missing costs remain visible', () => {
  const base = records();
  const data = withPayment(base, {
    status: 'available',
    currency: 'USD',
    settlementCurrency: 'USD',
    fxRate: '1',
    expectedMinor: 10000,
    initiatedMinor: 10000,
    receivedMinor: 10000,
    usableMinor: 10000,
    deductedFeeMinor: 0,
    bankFeeMinor: 0,
    intermediaryFeeMinor: 0,
    otherFeeMinor: 0,
    fxCostMinor: 0,
    knownFees: [...FEE_FIELDS],
    outcomeUncertain: false,
  });
  assert.equal(buildDesk(data, 'finance', now).items[0].bucket, 'done');
  const unknown = buildDesk(withPayment(data, { knownFees: [] }), 'finance', now);
  assert.equal(unknown.items[0].bucket, 'attention');
  assert.equal(unknown.items[0].action, 'reconcile');
});
