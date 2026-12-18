import { AppError, audit, getRecord, type DB } from '../database.js';
import type { Payment, User } from '../../shared/domain.js';
import { amountInput, digits, toMinor } from '../../shared/domain.js';
import { SUSD, assertSusdScript, hexUnits, isSusdScript } from './fiber-susd.js';
import {
  CKB_TESTNET_GENESIS,
  type Endpoint,
  assertInvoiceIdentity,
  callRpc,
  channelListSchema,
  invoiceStatusSchema,
  newInvoiceSchema,
  nodeInfoSchema,
  normalizeKey,
  paymentSchema,
  testnetConfig,
} from './fiber-testnet.js';

export type FiberConfig = {
  sender: Endpoint;
  recipient: Endpoint;
  senderNodeId?: string;
  recipientNodeId?: string;
};

export function fiberExecutionConfig(env: NodeJS.ProcessEnv = process.env): FiberConfig | null {
  const base = testnetConfig(env);
  if (!base) return null;
  return {
    ...base,
    senderNodeId: env.FIBER_TESTNET_SENDER_NODE_ID,
    recipientNodeId: env.FIBER_TESTNET_RECIPIENT_NODE_ID,
  };
}

function requireConfig(): FiberConfig {
  const config = fiberExecutionConfig();
  if (!config)
    throw new AppError(
      503,
      'Fiber testnet is not configured on the server. Use the manual bank workflow or ask an administrator to configure verified testnet nodes.',
    );
  return config;
}

async function nodeInfo(endpoint: Endpoint, expectedId?: string) {
  const parsed = nodeInfoSchema.safeParse(await callRpc(endpoint, 'node_info', []));
  if (!parsed.success)
    throw new AppError(503, 'Could not verify the configured Fiber node identity.');
  const { chain_hash: chain, version, pubkey } = parsed.data;
  if (chain !== CKB_TESTNET_GENESIS || !/^(?:fnn\/)?v?0\.10\.1(?:$|[\s(])/.test(version))
    throw new AppError(503, 'Configured Fiber node is not on verified CKB testnet v0.10.1.');
  if (expectedId && normalizeKey(pubkey) !== normalizeKey(expectedId))
    throw new AppError(409, 'The Fiber node identity does not match the expected node.');
  return { chain, version, pubkey };
}

// A status is evidence only after BOTH responses identify the intended payment.
// Keep execution and refresh on the same validation path; never expose partial success flags.
async function verifiedPaymentEvidence(
  config: FiberConfig,
  paymentHash: string,
  amountUnits: bigint,
  recipientNodeId: string,
) {
  const sent = paymentSchema.parse(
    await callRpc(config.sender, 'get_payment', [{ payment_hash: paymentHash }]),
  );
  if (sent.payment_hash !== paymentHash)
    throw new AppError(409, 'The sender payment hash does not match the recorded attempt.');
  const received = invoiceStatusSchema.parse(
    await callRpc(config.recipient, 'get_invoice', [{ payment_hash: paymentHash }]),
  );
  assertInvoiceIdentity(received.invoice, paymentHash, amountUnits, recipientNodeId, Date.now(), {
    allowExpired: true,
  });
  return {
    senderStatus: sent.status,
    recipientStatus: received.status,
    feeUnits: BigInt(sent.fee).toString(),
  };
}

function verifiedOutcome(
  evidence: Awaited<ReturnType<typeof verifiedPaymentEvidence>>,
): Payment['fiberExecutionState'] {
  if (evidence.senderStatus === 'Success' && evidence.recipientStatus === 'Paid')
    return 'succeeded';
  // A contradictory or incomplete result must never authorize another send.
  if (
    evidence.senderStatus === 'Failed' &&
    ['Open', 'Cancelled', 'Expired'].includes(evidence.recipientStatus)
  )
    return 'failed';
  return 'uncertain';
}

async function assertChannelReady(endpoint: Endpoint, amountUnits: bigint) {
  const raw = await callRpc(endpoint, 'list_channels', [{ include_closed: false }]);
  const parsed = channelListSchema.safeParse(raw);
  if (!parsed.success)
    throw new AppError(503, 'Could not verify Fiber channel state. No transfer was sent.');
  const ready = parsed.data.channels.filter((c) => c.state.state_name === 'ChannelReady');
  const susd = ready.filter(
    (c) => c.funding_udt_type_script && isSusdScript(c.funding_udt_type_script),
  );
  if (!susd.length)
    throw new AppError(409, 'No ready SUSD channel is available. No transfer was sent.');
  const outbound = susd.find((c) => BigInt(c.local_balance) >= amountUnits);
  if (!outbound)
    throw new AppError(
      409,
      'Insufficient SUSD outbound channel liquidity for this amount. No transfer was sent.',
    );
  return outbound;
}

// Fiber v0.10.1 expects both the fee cap and the timeout as 0x-prefixed hex strings. Keep the send
// request in one place so a real attempt cannot be rejected by a param-type mismatch.
export function sendPaymentParams(invoice: string, maxFeeUnits = 10_000_000n) {
  return { invoice, max_fee_amount: hexUnits(maxFeeUnits), timeout: hexUnits(90n) } as const;
}

export function businessAmountToUnits(p: Payment): bigint {
  // Guardrail: SUSD is a test asset only. We only allow a 1:1 unit mapping when the business record
  // is explicitly denominated as SUSD test units (same currency/settlement, fx 1). No USD valuation.
  if (p.currency !== 'SUSD' || p.settlementCurrency !== 'SUSD')
    throw new AppError(
      409,
      'Fiber testnet execution is only available for SUSD test-asset payments. No USD conversion is performed.',
    );
  if (Number(p.fxRate) !== 1) throw new AppError(409, 'SUSD test payments must use FX rate 1.');
  const minor = toMinor(amountInput(p.expectedMinor, p.currency), p.currency);
  // Business amounts use the app's 2-decimal display convention; the verified SUSD asset has 8
  // decimals. Scale the minor units to raw chain units. This is a decimal-unit conversion, not FX.
  const scale = SUSD.decimals - digits(p.currency);
  if (scale < 0)
    throw new AppError(409, 'SUSD test asset has fewer decimals than the business record.');
  return BigInt(minor) * 10n ** BigInt(scale);
}

function safeEvidence(input: {
  paymentHash: string;
  asset: string;
  network: string;
  amountUnits: string;
  senderStatus: string | null;
  recipientStatus: string | null;
  feeUnits: string | null;
  senderNodeId: string | null;
  recipientNodeId: string | null;
  checkedAt: string;
  state: Payment['fiberExecutionState'];
  error?: string | null;
}) {
  return {
    fiberPaymentHash: input.paymentHash,
    fiberAsset: input.asset,
    fiberNetwork: input.network,
    fiberAmountUnits: input.amountUnits,
    fiberSenderStatus: input.senderStatus,
    fiberRecipientStatus: input.recipientStatus,
    fiberFeeUnits: input.feeUnits,
    fiberSenderNodeId: input.senderNodeId,
    fiberRecipientNodeId: input.recipientNodeId,
    fiberCheckedAt: input.checkedAt,
    fiberLastError: input.error ?? null,
    fiberExecutionState: input.state,
  };
}

export async function executeFiberTestnetPayment(
  db: DB,
  paymentId: string,
  user: User,
  version: number,
) {
  const config = requireConfig();
  const first = getRecord<Payment>(db, 'payments', paymentId);
  if (first.version !== version)
    throw new AppError(409, 'This record changed in another session. Refresh it before saving.');
  if (first.method !== 'fiber_testnet')
    throw new AppError(409, 'This payment is not configured for Fiber testnet execution.');
  if (first.direction !== 'outgoing')
    throw new AppError(
      409,
      'Only outgoing supplier payments can be executed through Fiber testnet.',
    );
  if (
    first.outcomeUncertain ||
    first.fiberExecutionState === 'uncertain' ||
    first.fiberExecutionState === 'pending'
  )
    throw new AppError(
      409,
      'A previous Fiber execution is pending or uncertain. Check the existing payment before trying again. No transfer was retried.',
    );
  if (first.fiberExecutionState === 'succeeded' && first.fiberPaymentHash)
    return { ...first, alreadyVerified: true };
  if (first.status !== 'approved')
    throw new AppError(409, 'Payment must be approved before execution.');

  const amountUnits = businessAmountToUnits(first);
  const [senderInfo, recipientInfo] = await Promise.all([
    nodeInfo(config.sender, config.senderNodeId),
    nodeInfo(config.recipient, config.recipientNodeId),
  ]);
  if (normalizeKey(senderInfo.pubkey) === normalizeKey(recipientInfo.pubkey))
    throw new AppError(409, 'Sender and recipient Fiber nodes must be different.');

  await assertChannelReady(config.sender, amountUnits);

  // Create invoice on recipient.
  const invoiceRaw = await callRpc(config.recipient, 'new_invoice', [
    {
      amount: hexUnits(amountUnits),
      currency: 'Fibt',
      description: `Akeenah Flow ${first.reference} (${first.id})`,
      expiry: '0x384',
      udt_type_script: SUSD.typeScript,
    },
  ]);
  const invoice = newInvoiceSchema.parse(invoiceRaw);
  const paymentHash = invoice.invoice.data.payment_hash;
  const script = assertInvoiceIdentity(
    invoice.invoice,
    paymentHash,
    amountUnits,
    recipientInfo.pubkey,
  );
  assertSusdScript(script, 'invoice asset');

  // Persist pending attempt BEFORE sending funds.
  const pendingAt = new Date().toISOString();
  db.prepare(
    `UPDATE payments SET fiberPaymentHash=?, fiberAsset=?, fiberNetwork=?, fiberAmountUnits=?, fiberSenderStatus=?, fiberRecipientStatus=?, fiberFeeUnits=?, fiberSenderNodeId=?, fiberRecipientNodeId=?, fiberCheckedAt=?, fiberLastError=?, fiberExecutionState=?, version=version+1, updatedAt=? WHERE id=? AND version=? AND fiberExecutionState IN ('none','failed') AND status='approved'`,
  ).run(
    paymentHash,
    script || SUSD.args,
    'ckb-testnet',
    amountUnits.toString(),
    'Created',
    'Open',
    null,
    senderInfo.pubkey,
    recipientInfo.pubkey,
    pendingAt,
    null,
    'pending',
    pendingAt,
    first.id,
    first.version,
  );
  const changed = db.prepare('SELECT changes() c').get() as { c: number };
  if (!changed.c)
    throw new AppError(
      409,
      'Payment changed before execution. Refresh and review it. No transfer was sent.',
    );
  audit(
    db,
    first.id,
    user.name,
    'Fiber payment prepared',
    JSON.stringify({
      paymentHash,
      network: 'ckb-testnet',
      asset: 'SUSD',
      amountUnits: amountUnits.toString(),
      state: 'pending',
    }),
    first.dataset,
    pendingAt,
  );

  let sendError: unknown = null;
  try {
    await callRpc(config.sender, 'send_payment', [sendPaymentParams(invoice.invoice_address)]);
  } catch (e) {
    sendError = e;
  }

  // Always verify by querying both nodes after send attempt.
  let senderStatus: string | null = null;
  let recipientStatus: string | null = null;
  let feeUnits: string | null = null;
  let verifyError: string | null = null;
  let state: Payment['fiberExecutionState'] = 'uncertain';
  try {
    const verified = await verifiedPaymentEvidence(
      config,
      paymentHash,
      amountUnits,
      recipientInfo.pubkey,
    );
    ({ senderStatus, recipientStatus, feeUnits } = verified);
    state = verifiedOutcome(verified);
  } catch (e) {
    verifyError =
      e instanceof AppError ? e.message : 'Fiber payment evidence could not be validated.';
  }

  const checkedAt = new Date().toISOString();
  let error: string | null = null;
  if (state === 'failed') {
    error =
      verifyError || (sendError instanceof Error ? sendError.message : 'Fiber payment failed.');
  } else if (state === 'uncertain') {
    error =
      verifyError ||
      (sendError instanceof Error
        ? sendError.message
        : 'Payment outcome is uncertain. Check the existing payment before retrying.');
  }

  const evidence = safeEvidence({
    paymentHash,
    asset: `SUSD:${SUSD.args}`,
    network: 'ckb-testnet',
    amountUnits: amountUnits.toString(),
    senderStatus,
    recipientStatus,
    feeUnits,
    senderNodeId: senderInfo.pubkey,
    recipientNodeId: recipientInfo.pubkey,
    checkedAt,
    state,
    error,
  });

  const nextStatus = state === 'succeeded' ? 'received' : first.status;
  const saved = db
    .prepare(
      `UPDATE payments SET fiberPaymentHash=?, fiberAsset=?, fiberNetwork=?, fiberAmountUnits=?, fiberSenderStatus=?, fiberRecipientStatus=?, fiberFeeUnits=?, fiberSenderNodeId=?, fiberRecipientNodeId=?, fiberCheckedAt=?, fiberLastError=?, fiberExecutionState=?, status=?, initiatedAt=COALESCE(initiatedAt, ?), initiatedMinor=COALESCE(initiatedMinor, ?), receivedAt=COALESCE(receivedAt, ?), receivedMinor=COALESCE(receivedMinor, ?), updatedAt=?, version=version+1, outcomeUncertain=?, failureVerified=? WHERE id=? AND fiberPaymentHash=? AND version=?`,
    )
    .run(
      evidence.fiberPaymentHash,
      evidence.fiberAsset,
      evidence.fiberNetwork,
      evidence.fiberAmountUnits,
      evidence.fiberSenderStatus,
      evidence.fiberRecipientStatus,
      evidence.fiberFeeUnits,
      evidence.fiberSenderNodeId,
      evidence.fiberRecipientNodeId,
      evidence.fiberCheckedAt,
      evidence.fiberLastError,
      evidence.fiberExecutionState,
      nextStatus,
      state === 'succeeded' ? checkedAt : null,
      state === 'succeeded' ? first.expectedMinor : null,
      state === 'succeeded' ? checkedAt : null,
      state === 'succeeded' ? first.expectedMinor : null,
      checkedAt,
      state === 'uncertain' ? 1 : 0,
      state === 'failed' ? 1 : 0,
      first.id,
      paymentHash,
      first.version + 1,
    );
  if (saved.changes !== 1)
    throw new AppError(
      409,
      'Payment changed during verification. Check the existing payment; do not resend.',
    );
  audit(
    db,
    first.id,
    user.name,
    'Fiber payment verified',
    JSON.stringify({
      ...evidence,
      note:
        state === 'succeeded' ? 'Sender and recipient confirmed same SUSD testnet payment.' : error,
    }),
    first.dataset,
    checkedAt,
  );

  const updated = getRecord<Payment>(db, 'payments', first.id);
  if (state === 'succeeded') return updated;
  if (state === 'uncertain')
    throw new AppError(
      409,
      'Fiber payment outcome is uncertain. The existing payment was checked and recorded; do not retry until it is reviewed.',
    );
  throw new AppError(
    502,
    error || 'Fiber payment failed. No confirmed recipient payment was recorded.',
  );
}

export async function refreshFiberPaymentStatus(
  db: DB,
  paymentId: string,
  user: User,
  version: number,
) {
  const config = requireConfig();
  const p = getRecord<Payment>(db, 'payments', paymentId);
  if (p.version !== version)
    throw new AppError(409, 'This record changed in another session. Refresh it before saving.');
  if (p.method !== 'fiber_testnet' || p.direction !== 'outgoing')
    throw new AppError(409, 'This payment is not an outgoing Fiber testnet payment.');
  if (!p.fiberPaymentHash)
    throw new AppError(409, 'This payment has no Fiber payment hash to verify.');
  if (!p.fiberSenderNodeId || !p.fiberRecipientNodeId || p.fiberNetwork !== 'ckb-testnet')
    throw new AppError(409, 'The recorded Fiber node identities or network are missing.');
  const [, recipientInfo] = await Promise.all([
    nodeInfo(config.sender, p.fiberSenderNodeId),
    nodeInfo(config.recipient, p.fiberRecipientNodeId),
  ]);
  const amountUnits = businessAmountToUnits(p);
  if (p.fiberAmountUnits !== amountUnits.toString())
    throw new AppError(409, 'The recorded Fiber amount does not match this payment.');
  const verified = await verifiedPaymentEvidence(
    config,
    p.fiberPaymentHash,
    amountUnits,
    recipientInfo.pubkey,
  );
  const checkedAt = new Date().toISOString();
  const state = verifiedOutcome(verified);
  const saved = db
    .prepare(
      `UPDATE payments SET fiberSenderStatus=?, fiberRecipientStatus=?, fiberFeeUnits=?, fiberCheckedAt=?, fiberLastError=?, fiberExecutionState=?, status=?, initiatedAt=COALESCE(initiatedAt, ?), initiatedMinor=COALESCE(initiatedMinor, ?), receivedAt=COALESCE(receivedAt, ?), receivedMinor=COALESCE(receivedMinor, ?), outcomeUncertain=?, failureVerified=?, updatedAt=?, version=version+1 WHERE id=? AND version=?`,
    )
    .run(
      verified.senderStatus,
      verified.recipientStatus,
      verified.feeUnits,
      checkedAt,
      state === 'succeeded' ? null : 'Fiber payment not confirmed as received.',
      state,
      state === 'succeeded' ? (p.status === 'available' ? 'available' : 'received') : p.status,
      state === 'succeeded' ? checkedAt : null,
      state === 'succeeded' ? p.expectedMinor : null,
      state === 'succeeded' ? checkedAt : null,
      state === 'succeeded' ? p.expectedMinor : null,
      state === 'uncertain' ? 1 : 0,
      state === 'failed' ? 1 : 0,
      checkedAt,
      p.id,
      p.version,
    );
  if (saved.changes !== 1)
    throw new AppError(
      409,
      'Payment changed during verification. Refresh it and check the existing payment.',
    );
  audit(
    db,
    p.id,
    user.name,
    'Fiber payment rechecked',
    JSON.stringify({
      paymentHash: p.fiberPaymentHash,
      senderStatus: verified.senderStatus,
      recipientStatus: verified.recipientStatus,
      state,
    }),
    p.dataset,
    checkedAt,
  );
  return getRecord<Payment>(db, 'payments', p.id);
}
