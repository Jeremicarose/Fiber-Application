import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  COST_STEPS,
  compareRoutes,
  sampleComparison,
  type Comparison,
} from '../shared/comparison.js';
import { openDatabase, snapshot } from '../server/database.js';
import {
  createComparison,
  initializeComparison,
  readComparison,
  saveComparison,
  saveObservation,
  observations,
} from '../server/supplier-comparison.js';
import {
  CKB_TESTNET_GENESIS,
  testnetConfig,
  testnetReadiness,
  verifyTestnetPayment,
  type RpcRead,
  type TestnetConfig,
} from '../server/providers/fiber-testnet.js';
import type { User } from '../shared/domain.js';

const user: User = {
  id: 'review-only',
  name: 'Test reviewer',
  email: 'review@example.com',
  role: 'admin',
};
function input(c: Comparison) {
  const route = (r: Comparison['bank']) => ({
    costs: Object.fromEntries(
      COST_STEPS.map(({ id }) => [
        id,
        {
          amount: r.costs[id].value === null ? null : (r.costs[id].value! / 100).toFixed(2),
          note: r.costs[id].note,
        },
      ]),
    ),
    hoursToUsable: {
      amount: r.hoursToUsable.value === null ? null : String(r.hoursToUsable.value),
      note: r.hoursToUsable.note,
    },
    usableUSD: {
      amount: r.usableUSD.value === null ? null : (r.usableUSD.value / 100).toFixed(2),
      note: r.usableUSD.note,
    },
    receiptReference: r.receiptReference,
  });
  return {
    version: c.version,
    bank: route(c.bank),
    fiber: route(c.fiber),
    supplierNeeds: c.supplierNeeds,
    supplierAssumption: c.supplierAssumption,
  };
}
test('unknown route costs are never zero or a verified saving', () => {
  const c = sampleComparison('test', new Date().toISOString());
  const result = compareRoutes(c);
  assert.equal(result.bank.totalCost, 24500);
  assert.equal(result.bank.totalForFullObligation, 1004500);
  assert.equal(result.fiber.totalCost, null);
  assert.equal(result.estimatedCostDifference, null);
  assert.equal(result.fiber.outstanding, null);
  assert.equal(result.verifiedSavings, false);
  assert.equal(result.productionRouteAvailable, false);
  for (const step of COST_STEPS)
    c.fiber.costs[step.id] = { value: 0, note: 'Explicit zero-cost assumption for a test.' };
  c.fiber.costs.acquisition.value = 12000;
  c.fiber.costs.conversion.value = 20000;
  const moreExpensive = compareRoutes(c);
  assert.equal(moreExpensive.fiber.totalCost, 32000);
  assert.equal(moreExpensive.estimatedCostDifference, -7500);
  assert.equal(moreExpensive.verifiedSavings, false);
  c.supplierNeeds = 'digital_asset';
  c.fiber.hoursToUsable = { value: 1, note: 'Hypothetical time, not observed.' };
  assert.equal(compareRoutes(c).matchedOutcome, false);
  assert.equal(compareRoutes(c).estimatedCostDifference, null);
  assert.equal(compareRoutes(c).estimatedTimeDifference, null);
});
test('comparison saves survive restart and cannot create or clear live obligations', () => {
  const directory = mkdtempSync(join(tmpdir(), 'akeenah-comparison-'));
  const path = join(directory, 'test.sqlite');
  let db = openDatabase(path);
  try {
    initializeComparison(db);
    const c = createComparison(db, user);
    assert.deepEqual(createComparison(db, user), c);
    assert.equal(db.prepare('SELECT count(*) n FROM supplier_comparisons').get()!.n, 1);
    const body = input(c);
    body.bank.usableUSD = {
      amount: '9000',
      note: 'Simulated partial receipt, not real supplier funds.',
    };
    body.bank.receiptReference = 'SIMULATED-RECEIPT';
    const saved = saveComparison(db, body, user);
    assert.equal(compareRoutes(saved).bank.outstanding, 80000);
    assert.throws(() => saveComparison(db, body, user), /Another employee/);
    assert.equal(snapshot(db, 'live').payments.length, 0);
    assert.equal(snapshot(db, 'live').orders.length, 0);
    assert.equal(snapshot(db, 'live').events.length, 0);
    db.close();
    db = openDatabase(path);
    initializeComparison(db);
    assert.deepEqual(readComparison(db), saved);
    assert.equal(snapshot(db, 'demo').events.length, 2);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
test('estimates require a basis even for zero, and reject spoofed verified values', () => {
  const db = openDatabase(':memory:');
  initializeComparison(db);
  try {
    const c = createComparison(db, user);
    const noBasis = input(c);
    noBasis.fiber.costs.transfer = { amount: '0', note: '' };
    assert.throws(() => saveComparison(db, noBasis, user));
    const invalid = input(c);
    invalid.fiber.costs.transfer = { amount: '-1', note: 'Bad negative fee amount' };
    assert.throws(() => saveComparison(db, invalid, user));
    const noReference = input(c);
    noReference.bank.usableUSD = { amount: '9800', note: 'Fictional confirmation example' };
    assert.throws(() => saveComparison(db, noReference, user));
    assert.throws(() => saveComparison(db, { ...input(c), verifiedSavings: true }, user));
    assert.deepEqual(readComparison(db), c);
  } finally {
    db.close();
  }
});

// MOCK RPC fixtures are used only in this test process, never in the app's demo data.
const paymentHash = '0x' + 'a'.repeat(64);
const config: TestnetConfig = {
  sender: { url: 'http://127.0.0.1:8227' },
  recipient: { url: 'http://127.0.0.1:8237' },
};
function mockRpc(
  options: {
    chain?: string;
    version?: string;
    senderStatus?: string;
    recipientStatus?: string;
    invoiceHash?: string;
    currency?: string;
  } = {},
): RpcRead {
  const start = Date.now() - 5000;
  return async (endpoint, method) => {
    if (method === 'node_info')
      return {
        version: options.version || '0.10.1',
        chain_hash: options.chain || CKB_TESTNET_GENESIS,
        pubkey: (endpoint.url === config.sender.url ? '02' : '03') + 'b'.repeat(64),
      };
    if (method === 'get_payment')
      return {
        payment_hash: paymentHash,
        status: options.senderStatus || 'Success',
        fee: '0xa',
        created_at: '0x' + start.toString(16),
        last_updated_at: '0x' + (start + 20).toString(16),
        payment_preimage: 'SECRET-MUST-NOT-BE-STORED',
      };
    return {
      status: options.recipientStatus || 'Paid',
      invoice_address: 'not-used-by-this-verifier',
      invoice: {
        currency: options.currency || 'Fibt',
        amount: '0x5f5e100',
        data: { payment_hash: options.invoiceHash || paymentHash },
      },
    };
  };
}
test('testnet evidence requires matching success on both configured nodes and never settles USD', async () => {
  const db = openDatabase(':memory:');
  initializeComparison(db);
  try {
    const before = createComparison(db, user);
    const result = await verifyTestnetPayment(paymentHash, config, mockRpc());
    assert.equal(result.networkSuccess, true);
    assert.equal(result.invoiceAmountUnits, '100000000');
    assert.equal(result.feeUnits, '10');
    assert.equal(result.networkSeconds, 0.02);
    assert.equal(JSON.stringify(result).includes('SECRET'), false);
    saveObservation(db, result, user);
    assert.equal(observations(db).length, 1);
    assert.deepEqual(readComparison(db), before);
    assert.equal(compareRoutes(before).fiber.totalCost, null);
    assert.equal(snapshot(db, 'live').events.length, 0);
    const pending = await verifyTestnetPayment(
      paymentHash,
      config,
      mockRpc({ senderStatus: 'Inflight', recipientStatus: 'Received' }),
    );
    assert.equal(pending.networkSuccess, false);
    assert.equal(pending.networkSeconds, null);
    const oneSided = await verifyTestnetPayment(
      paymentHash,
      config,
      mockRpc({ recipientStatus: 'Open' }),
    );
    assert.equal(oneSided.networkSuccess, false);
    const failed = await verifyTestnetPayment(
      paymentHash,
      config,
      mockRpc({ senderStatus: 'Failed' }),
    );
    assert.equal(failed.networkSuccess, false);
  } finally {
    db.close();
  }
});
test('wrong network, hash, version, absent node and malformed responses fail closed', async () => {
  await assert.rejects(verifyTestnetPayment(paymentHash, null), /No running testnet/);
  await assert.rejects(
    verifyTestnetPayment(paymentHash, config, mockRpc({ chain: '0x' + '0'.repeat(64) })),
    /Both nodes/,
  );
  await assert.rejects(
    verifyTestnetPayment(paymentHash, config, mockRpc({ version: '0.9.0' })),
    /Both nodes/,
  );
  await assert.rejects(
    verifyTestnetPayment(paymentHash, config, mockRpc({ invoiceHash: '0x' + 'c'.repeat(64) })),
    /same non-zero/,
  );
  await assert.rejects(
    verifyTestnetPayment(paymentHash, config, mockRpc({ currency: 'Fibb' })),
    /RPC contract/,
  );
  await assert.rejects(
    verifyTestnetPayment(paymentHash, config, async () => {
      throw new Error('SECRET node token');
    }),
    (error) => error instanceof Error && !error.message.includes('SECRET'),
  );
  assert.equal(testnetReadiness({}).configured, false);
  assert.throws(
    () =>
      testnetConfig({
        FIBER_TESTNET_SENDER_RPC_URL: 'http://user:secret@example.com',
        FIBER_TESTNET_RECIPIENT_RPC_URL: 'https://example.com',
      }),
    /credentials/,
  );
});
