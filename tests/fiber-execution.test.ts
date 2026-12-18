import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STAGES,
  FEE_FIELDS,
  outstanding,
  type Payment,
  type User,
} from '../shared/domain.js';
import { getRecord, insert, openDatabase } from '../server/database.js';
import { createPayment, saveOrder, saveParty, transitionPayment } from '../server/service.js';
import {
  businessAmountToUnits,
  executeFiberTestnetPayment,
  refreshFiberPaymentStatus,
  sendPaymentParams,
} from '../server/providers/fiber-executor.js';
import { CKB_TESTNET_GENESIS } from '../server/providers/fiber-testnet.js';
import { SUSD } from '../server/providers/fiber-susd.js';

const susdPayment = (changes: Partial<Payment> = {}): Payment => ({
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
  direction: 'outgoing',
  currency: 'SUSD',
  settlementCurrency: 'SUSD',
  method: 'fiber_testnet',
  status: 'approved',
  expectedMinor: 200,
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
  dueDate: '2026-12-20',
  requestedAt: '2026-12-17T00:00:00.000Z',
  approvedAt: '2026-12-17T00:00:00.000Z',
  initiatedAt: null,
  receivedAt: null,
  usableAt: null,
  transactionRef: '',
  notes: '',
  dataset: 'live',
  version: 1,
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  ...changes,
});

test('SUSD business amounts scale to the verified 8-decimal chain units', () => {
  assert.equal(businessAmountToUnits(susdPayment({ expectedMinor: 200 })), 200_000_000n);
  assert.equal(businessAmountToUnits(susdPayment({ expectedMinor: 1 })), 1_000_000n);
  assert.equal(businessAmountToUnits(susdPayment({ expectedMinor: 0 })), 0n);
});

test('Fiber v0.10.1 send request uses hex timeout and hex fee cap', () => {
  assert.deepEqual(sendPaymentParams('fibt1invoice', 10_000_000n), {
    invoice: 'fibt1invoice',
    max_fee_amount: '0x989680',
    timeout: '0x5a',
  });
});

test('Fiber execution refuses non-SUSD amounts and invented FX', () => {
  assert.throws(() => businessAmountToUnits(susdPayment({ currency: 'USD' })), /SUSD test-asset/);
  assert.throws(() => businessAmountToUnits(susdPayment({ fxRate: '1.5' })), /FX rate 1/);
});

// All RPC responses below are test fixtures. These tests never contact a Fiber node.
const senderKey = '02' + '1'.repeat(64);
const recipientKey = '03' + '2'.repeat(64);
const paymentHash = '0x' + 'a'.repeat(64);
const user: User = {
  id: 'fiber-test-operator',
  name: 'Fiber test operator',
  email: 'fiber-test@example.com',
  role: 'admin',
};

function invoiceFixture() {
  const args = Buffer.from(SUSD.args.slice(2), 'hex');
  const script = Buffer.alloc(53 + args.length);
  [script.length, 16, 48, 49].forEach((value, index) => script.writeUInt32LE(value, index * 4));
  Buffer.from(SUSD.codeHash.slice(2), 'hex').copy(script, 16);
  script[48] = 1;
  script.writeUInt32LE(args.length, 49);
  args.copy(script, 53);
  return {
    currency: 'Fibt',
    amount: '0xbebc200', // 2 SUSD, with eight asset decimals.
    data: {
      payment_hash: paymentHash,
      timestamp: '0x' + Date.now().toString(16),
      attrs: [
        { udt_script: '0x' + script.toString('hex') },
        { payee_public_key: recipientKey },
        { expiry_time: '0x384' },
      ],
    },
  };
}

function executionFixture(t: TestContext) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  insert(db, 'users', { ...user, passwordHash: 'test-only-not-a-login' });
  const contact = (kind: 'client' | 'supplier') =>
    saveParty(
      db,
      {
        kind,
        name: `Fixture ${kind}`,
        country: 'Kenya',
        currency: 'SUSD',
        currencies: ['SUSD'],
        methods: ['fiber_testnet'],
        dataset: 'demo',
        acceptsDigital: kind === 'supplier',
        canUseDigital: kind === 'supplier',
        verificationNote: 'Mock receiving node in an isolated automated test.',
      },
      user,
    );
  const client = contact('client');
  const supplier = contact('supplier');
  const order = saveOrder(
    db,
    {
      reference: 'FIBER-TEST',
      description: 'Mock Fiber payment lifecycle',
      clientId: client.id,
      supplierId: supplier.id,
      clientCurrency: 'SUSD',
      supplierCurrency: 'SUSD',
      clientQuote: '2',
      supplierQuote: '2',
      stage: DEFAULT_STAGES[0],
      dataset: 'demo',
    },
    user,
  );
  let payment = createPayment(
    db,
    {
      reference: 'FIBER-TEST-PAYMENT',
      orderId: order.id,
      direction: 'outgoing',
      currency: 'SUSD',
      settlementCurrency: 'SUSD',
      method: 'fiber_testnet',
      expected: '2',
      confirmObligation: true,
      submitForApproval: true,
      dueDate: '2026-12-20',
      requestedAt: new Date().toISOString(),
      fxRate: '1',
      dataset: 'demo',
    },
    user,
  );
  payment = transitionPayment(
    db,
    payment.id,
    {
      status: 'approved',
      confirmed: true,
      version: payment.version,
    },
    user,
  );

  const env = {
    FIBER_TESTNET_SENDER_RPC_URL: 'http://127.0.0.1:18247',
    FIBER_TESTNET_RECIPIENT_RPC_URL: 'http://127.0.0.1:18257',
    FIBER_TESTNET_SENDER_NODE_ID: senderKey,
    FIBER_TESTNET_RECIPIENT_NODE_ID: recipientKey,
  };
  const original = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const state = {
    senderStatus: 'Success',
    recipientStatus: 'Paid',
    senderHash: paymentHash,
    senderKey,
    recipientKey,
    invoice: invoiceFixture(),
    createdInvoice: invoiceFixture(),
    readError: false,
    sendError: false,
    sends: 0,
    invoices: 0,
  };
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const request = JSON.parse(options.body as string);
    let result: unknown;
    switch (request.method) {
      case 'node_info':
        result = {
          version: '0.10.1',
          chain_hash: CKB_TESTNET_GENESIS,
          pubkey: url === env.FIBER_TESTNET_SENDER_RPC_URL ? state.senderKey : state.recipientKey,
        };
        break;
      case 'list_channels':
        result = {
          channels: [
            {
              channel_id: '0x' + 'b'.repeat(64),
              state: { state_name: 'ChannelReady' },
              local_balance: '0x2540be400',
              remote_balance: '0x0',
              funding_udt_type_script: SUSD.typeScript,
            },
          ],
        };
        break;
      case 'new_invoice':
        state.invoices++;
        result = { invoice_address: 'mock-fibt-invoice', invoice: state.createdInvoice };
        break;
      case 'parse_invoice':
        result = { invoice: invoiceFixture() };
        break;
      case 'send_payment':
        state.sends++;
        if (state.sendError) throw new Error('Mock connection lost after submission');
        result = { payment_hash: paymentHash, status: 'Inflight' };
        break;
      case 'get_payment':
        if (state.readError) throw new Error('Mock read unavailable');
        result = {
          payment_hash: state.senderHash,
          status: state.senderStatus,
          fee: '0x0',
          created_at: '0x' + (Date.now() - 1000).toString(16),
          last_updated_at: '0x' + Date.now().toString(16),
        };
        break;
      case 'get_invoice':
        result = { status: state.recipientStatus, invoice: state.invoice };
        break;
      default:
        throw new Error(`Unexpected mock RPC: ${request.method}`);
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return {
    db,
    payment,
    state,
    read: () => getRecord<Payment>(db, 'payments', payment.id),
    execute: (version = payment.version) =>
      executeFiberTestnetPayment(db, payment.id, user, version),
    refresh: () =>
      refreshFiberPaymentStatus(
        db,
        payment.id,
        user,
        getRecord<Payment>(db, 'payments', payment.id).version,
      ),
  };
}

test('invalid invoice evidence leaves the attempt uncertain and receipt unset', async (t) => {
  const f = executionFixture(t);
  f.state.invoice.amount = '0x1';
  await assert.rejects(f.execute(), /uncertain/i);
  const saved = f.read();
  assert.equal(saved.fiberExecutionState, 'uncertain');
  assert.equal(saved.outcomeUncertain, true);
  assert.equal(saved.failureVerified, false);
  assert.equal(saved.receivedMinor, null);
  assert.equal(saved.receivedAt, null);
  assert.equal(outstanding(saved), saved.expectedMinor);
  await assert.rejects(f.execute(saved.version), /pending or uncertain/i);
  assert.equal(f.state.sends, 1);
});

test('a sender response must identify the stored payment on execution and refresh', async (t) => {
  const f = executionFixture(t);
  f.state.senderHash = '0x' + 'c'.repeat(64);
  await assert.rejects(f.execute(), /uncertain/i);
  await assert.rejects(f.refresh(), /uncertain|match/i);
  assert.equal(f.read().fiberExecutionState, 'uncertain');
  assert.equal(f.read().receivedMinor, null);
  assert.equal(f.state.sends, 1);
});

test('network receipt is recorded without marking funds usable or reconciled', async (t) => {
  const f = executionFixture(t);
  const saved = await f.execute();
  assert.equal(saved.fiberExecutionState, 'succeeded');
  assert.equal(saved.status, 'received');
  assert.equal(saved.receivedMinor, saved.expectedMinor);
  assert.ok(saved.receivedAt);
  assert.equal(saved.usableMinor, null);
  assert.equal(saved.usableAt, null);
  assert.deepEqual(saved.knownFees, []);
  await f.execute(saved.version);
  assert.equal(f.state.sends, 1);
});

test('an inflight submission is unconfirmed until both nodes confirm the same payment', async (t) => {
  const f = executionFixture(t);
  f.state.senderStatus = 'Inflight';
  f.state.recipientStatus = 'Open';
  await assert.rejects(f.execute(), /uncertain/i);
  assert.equal(f.read().fiberExecutionState, 'uncertain');
  assert.equal(f.read().receivedMinor, null);
  await assert.rejects(f.execute(f.read().version), /pending or uncertain/i);
  f.state.senderStatus = 'Success';
  f.state.recipientStatus = 'Paid';
  const confirmed = await f.refresh();
  assert.equal(confirmed.fiberExecutionState, 'succeeded');
  assert.equal(confirmed.status, 'received');
  assert.equal(confirmed.receivedMinor, confirmed.expectedMinor);
  assert.equal(confirmed.usableMinor, null);
  assert.equal(f.state.sends, 1);
});

test('conflicting terminal statuses never authorize a retry', async (t) => {
  const f = executionFixture(t);
  f.state.recipientStatus = 'Expired';
  await assert.rejects(f.execute(), /uncertain/i);
  assert.equal(f.read().failureVerified, false);
  await assert.rejects(f.execute(f.read().version), /pending or uncertain/i);
  assert.equal(f.state.sends, 1);
});

test('lost responses are recovered by checking the recorded hash, without resending', async (t) => {
  const f = executionFixture(t);
  f.state.sendError = true;
  f.state.readError = true;
  await assert.rejects(f.execute(), /uncertain/i);
  assert.equal(f.read().fiberPaymentHash, paymentHash);
  f.state.readError = false;
  const recovered = await f.refresh();
  assert.equal(recovered.fiberExecutionState, 'succeeded');
  assert.equal(recovered.receivedMinor, recovered.expectedMinor);
  assert.equal(recovered.usableMinor, null);
  assert.equal(f.state.sends, 1);
});

test('refresh checks the node identities stored with the original attempt', async (t) => {
  const f = executionFixture(t);
  await f.execute();
  f.state.senderKey = '02' + '9'.repeat(64);
  await assert.rejects(f.refresh(), /identity|node|uncertain/i);
  assert.equal(f.state.sends, 1);
});

const invalidInvoices: Array<[string, (invoice: ReturnType<typeof invoiceFixture>) => void]> = [
  [
    'payment hash',
    (invoice) => {
      invoice.data.payment_hash = '0x' + 'd'.repeat(64);
    },
  ],
  [
    'asset',
    (invoice) => {
      invoice.data.attrs[0] = { udt_script: '0x00' };
    },
  ],
  [
    'payee',
    (invoice) => {
      invoice.data.attrs[1] = { payee_public_key: senderKey };
    },
  ],
  [
    'network',
    (invoice) => {
      invoice.currency = 'Fibd';
    },
  ],
  [
    'missing expiry',
    (invoice) => {
      invoice.data.attrs.pop();
    },
  ],
];
for (const [field, invalidate] of invalidInvoices) {
  test(`invalid ${field} evidence cannot confirm or authorize retry`, async (t) => {
    const f = executionFixture(t);
    invalidate(f.state.invoice);
    await assert.rejects(f.execute(), /uncertain/i);
    assert.equal(f.read().fiberExecutionState, 'uncertain');
    assert.equal(f.read().receivedMinor, null);
    assert.equal(f.read().failureVerified, false);
    // Refresh uses the same checks and must not promote this attempt to received.
    await assert.rejects(f.refresh());
    assert.equal(f.read().fiberExecutionState, 'uncertain');
    assert.equal(f.read().receivedMinor, null);
    assert.equal(f.state.sends, 1);
  });
}

test('an invalid newly created invoice is rejected before submission', async (t) => {
  const f = executionFixture(t);
  f.state.createdInvoice.amount = '0x1';
  await assert.rejects(f.execute(), /match/i);
  assert.equal(f.state.sends, 0);
  assert.equal(f.read().fiberPaymentHash, null);
  assert.equal(f.read().fiberExecutionState, 'none');
});

test('a fully validated failed payment can be distinguished from an uncertain outcome', async (t) => {
  const f = executionFixture(t);
  f.state.senderStatus = 'Failed';
  f.state.recipientStatus = 'Open';
  await assert.rejects(f.execute(), /failed/i);
  assert.equal(f.read().fiberExecutionState, 'failed');
  assert.equal(f.read().failureVerified, true);
  assert.equal(f.read().outcomeUncertain, false);
  assert.equal(f.read().receivedMinor, null);
});

test('a failed sender status with invalid invoice evidence remains uncertain', async (t) => {
  const f = executionFixture(t);
  f.state.senderStatus = 'Failed';
  f.state.recipientStatus = 'Open';
  f.state.invoice.amount = '0x1';
  await assert.rejects(f.execute(), /uncertain/i);
  assert.equal(f.read().failureVerified, false);
  assert.equal(f.read().fiberExecutionState, 'uncertain');
});

test('an expired but paid invoice can verify the original payment', async (t) => {
  const f = executionFixture(t);
  f.state.invoice.data.timestamp = '0x1';
  const saved = await f.execute();
  assert.equal(saved.fiberExecutionState, 'succeeded');
  assert.equal(saved.status, 'received');
  assert.equal(saved.usableMinor, null);
});

test('simultaneous executions submit only once', async (t) => {
  const f = executionFixture(t);
  const results = await Promise.allSettled([f.execute(), f.execute()]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  assert.equal(f.state.sends, 1);
  assert.equal(f.read().fiberExecutionState, 'succeeded');
});

test('a network refresh preserves separately confirmed usable funds', async (t) => {
  const f = executionFixture(t);
  const received = await f.execute();
  const available = transitionPayment(
    f.db,
    received.id,
    {
      status: 'available',
      version: received.version,
      confirmed: true,
      amount: '2',
      transactionRef: 'TEST-ONLY-USABILITY-EVIDENCE',
    },
    user,
  );
  const refreshed = await f.refresh();
  assert.equal(refreshed.status, 'available');
  assert.equal(refreshed.usableMinor, available.usableMinor);
  assert.equal(refreshed.usableAt, available.usableAt);
  assert.equal(refreshed.receivedAt, received.receivedAt);
  assert.equal(f.state.sends, 1);
});
