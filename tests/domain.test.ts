import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  convert,
  money,
  FEE_FIELDS,
  outstanding,
  reconcile,
  summarize,
  toMinor,
  type Payment,
} from '../shared/domain.js';
const payment = (changes: Partial<Payment> = {}): Payment => ({
  knownFees: [...FEE_FIELDS],
  obligationConfirmedAt: null,
  outcomeUncertain: false,
  failureVerified: false,
  reviewNote: '',
  replacesPaymentId: null,
  id: 'p',
  reference: 'P1',
  orderId: 'o',
  partyId: 'c',
  direction: 'incoming',
  currency: 'USD',
  settlementCurrency: 'USD',
  method: 'bank_transfer',
  status: 'draft',
  expectedMinor: 10000,
  initiatedMinor: null,
  receivedMinor: null,
  usableMinor: null,
  bankFeeMinor: 0,
  intermediaryFeeMinor: 0,
  fxCostMinor: 0,
  otherFeeMinor: 0,
  deductedFeeMinor: 0,
  feeResponsibility: 'unconfirmed',
  recipientFeeMinor: 0,
  feeAgreementNote: '',
  fxRate: '1',
  fiberPaymentHash: null,
  fiberAsset: null,
  fiberNetwork: null,
  fiberAmountUnits: null,
  fiberSenderStatus: null,
  fiberRecipientStatus: null,
  fiberFeeUnits: null,
  fiberSenderNodeId: null,
  fiberRecipientNodeId: null,
  fiberCheckedAt: null,
  fiberLastError: null,
  fiberExecutionState: 'none',
  dueDate: '2020-01-05',
  requestedAt: '2020-01-01T00:00:00.000Z',
  approvedAt: null,
  initiatedAt: null,
  receivedAt: null,
  usableAt: null,
  transactionRef: '',
  notes: '',
  dataset: 'live',
  version: 1,
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  ...changes,
});
test('money uses exact minor units and respects currency precision', () => {
  assert.equal(toMinor('0.29', 'USD'), 29);
  assert.equal(toMinor('100', 'JPY'), 100);
  assert.throws(() => toMinor('1.001', 'USD'));
  assert.throws(() => toMinor('1.5', 'JPY'));
  assert.throws(() => toMinor('-1', 'USD'));
  assert.throws(() => toMinor('1e8', 'USD'));
});
test('FX conversion uses rational arithmetic and rounds destination minor units once', () => {
  assert.equal(convert(12345, 'USD', 'KES', '129.55'), 1599295);
  assert.equal(convert(12345, 'USD', 'JPY', '150'), 18518);
  assert.equal(convert(1, 'JPY', 'USD', '0.0067'), 1);
});
test('initiation alone never clears an obligation; confirmed partial receipt leaves a balance', () => {
  assert.equal(outstanding(payment({ status: 'initiated', initiatedMinor: 10000 })), 10000);
  assert.equal(outstanding(payment({ status: 'received', receivedMinor: 6000 })), 4000);
  assert.equal(
    outstanding(payment({ status: 'available', receivedMinor: 6000, usableMinor: 5900 })),
    4000,
  );
  assert.equal(outstanding(payment({ status: 'failed' })), 10000);
  assert.equal(outstanding(payment({ status: 'cancelled' })), 0);
});
test('supplier is still owed deducted charges when no agreement allows a net payment', () => {
  const p = payment({
    direction: 'outgoing',
    status: 'available',
    expectedMinor: 100000,
    initiatedMinor: 100000,
    bankFeeMinor: 24500,
    deductedFeeMinor: 24500,
    receivedMinor: 75500,
    usableMinor: 75500,
  });
  assert.equal(
    reconcile(p).receivedDifference,
    0,
    'The bank transfer itself matches its deductions.',
  );
  assert.equal(
    outstanding(p),
    24500,
    'Transfer deductions do not automatically settle the supplier obligation.',
  );
  assert.equal(summarize([p]).currencies[0].outgoing, 24500);
});
test('FX receipt and explicitly recipient-borne fees settle the corresponding obligation', () => {
  const p = payment({
    status: 'received',
    settlementCurrency: 'KES',
    fxRate: '130',
    initiatedMinor: 10000,
    receivedMinor: 1274000,
    deductedFeeMinor: 200,
    bankFeeMinor: 200,
    fxCostMinor: 300,
    feeResponsibility: 'recipient',
    recipientFeeMinor: 200,
    feeAgreementNote: 'Recipient accepted deductions in the signed payment terms.',
  });
  assert.equal(outstanding(p), 0);
  assert.equal(reconcile(p).predicted, 1274000);
  assert.equal(reconcile(p).receivedDifference, 0); // FX cost must not be deducted a second time.
  assert.equal(outstanding({ ...p, feeResponsibility: 'sender' }), 200);
});
test('reconciliation distinguishes missing evidence from measured differences', () => {
  assert.equal(reconcile(payment()).receivedDifference, null);
  const r = reconcile(
    payment({
      initiatedMinor: 9500,
      receivedMinor: 9100,
      usableMinor: 9000,
      deductedFeeMinor: 300,
    }),
  );
  assert.equal(r.initiatedDifference, -500);
  assert.equal(r.receivedDifference, -100);
  assert.equal(r.usableDifference, -100);
});
test('analytics groups unlike currencies and uses only complete, uncancelled timestamp pairs', () => {
  const result = summarize([
    payment({
      currency: 'USD',
      bankFeeMinor: 300,
      intermediaryFeeMinor: 100,
      otherFeeMinor: 50,
      fxCostMinor: 200,
      approvedAt: '2020-01-02T00:00:00.000Z',
      initiatedAt: '2020-01-02T02:00:00.000Z',
      receivedAt: '2020-01-04T02:00:00.000Z',
    }),
    payment({ id: 'p2', currency: 'KES', expectedMinor: 500000 }),
    payment({
      id: 'p3',
      status: 'cancelled',
      initiatedAt: '2020-01-02T00:00:00.000Z',
      receivedAt: '2020-01-10T00:00:00.000Z',
    }),
  ]);
  assert.equal(result.currencies.find((c) => c.currency === 'USD')!.incoming, 10000);
  assert.equal(result.currencies.find((c) => c.currency === 'KES')!.incoming, 500000);
  assert.equal(result.currencies.find((c) => c.currency === 'USD')!.charges, 450);
  assert.equal(result.currencies.find((c) => c.currency === 'USD')!.fx, 200);
  assert.deepEqual(result.settlement, { value: 48, samples: 1 });
  assert.deepEqual(result.initiation, { value: 2, samples: 1 });
  assert.deepEqual(result.availability, { value: null, samples: 0 });
});

test('unknown costs stay unknown; an explicitly reported zero is a measured observation', () => {
  const unknown = payment({
    knownFees: [],
    bankFeeMinor: 0,
    intermediaryFeeMinor: 0,
    fxCostMinor: 0,
    otherFeeMinor: 0,
    deductedFeeMinor: 0,
  });
  const incomplete = summarize([unknown]).currencies[0];
  assert.equal(incomplete.bank, null);
  assert.equal(incomplete.fx, null);
  assert.equal(incomplete.charges, null);
  assert.equal(incomplete.averageCost, null);
  assert.equal(incomplete.unknownCosts, 1);
  const reported = { ...unknown, knownFees: [...FEE_FIELDS] };
  const complete = summarize([reported]).currencies[0];
  assert.equal(complete.charges, 0);
  assert.equal(complete.averageCost, 0);
  assert.equal(complete.completeCosts, 1);
  assert.equal(summarize([unknown, reported]).currencies[0].completeCosts, 1);
});

test('test-asset amounts render without treating their symbol as an ISO fiat currency', () => {
  assert.match(money(123400, 'SUSD'), /SUSD \(test\).*1,234\.00/);
});
