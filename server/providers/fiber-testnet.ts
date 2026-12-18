import { z } from 'zod';
import { AppError } from '../database.js';
import type { FiberObservation } from '../../shared/comparison.js';
import { assertSusdScript } from './fiber-susd.js';

export const CKB_TESTNET_GENESIS =
  '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
export type FiberRpcMethod =
  | 'node_info'
  | 'get_payment'
  | 'get_invoice'
  | 'list_channels'
  | 'new_invoice'
  | 'parse_invoice'
  | 'send_payment';
export type Endpoint = { url: string; token?: string };
export type TestnetConfig = { sender: Endpoint; recipient: Endpoint };
export type RpcCall = (
  endpoint: Endpoint,
  method: FiberRpcMethod,
  params: unknown[],
) => Promise<unknown>;
export type RpcRead = RpcCall;
const hash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((v) => v.toLowerCase());
const units = z.string().regex(/^0x[0-9a-fA-F]{1,32}$/);
export const nodeInfoSchema = z.object({
  version: z.string(),
  chain_hash: hash,
  pubkey: z.string().regex(/^(?:0x)?0[23][0-9a-fA-F]{64}$/),
});
export const paymentSchema = z.object({
  payment_hash: hash,
  status: z.enum(['Created', 'Inflight', 'Success', 'Failed']),
  fee: units,
  created_at: units,
  last_updated_at: units,
});
export const invoiceAttrSchema = z.object({
  description: z.string().optional(),
  expiry_time: units.optional(),
  udt_script: z.string().optional(),
  payee_public_key: z.string().optional(),
});
export const ckbInvoiceSchema = z.object({
  currency: z.literal('Fibt'),
  amount: units,
  data: z.object({
    payment_hash: hash,
    timestamp: units.optional(),
    attrs: z.array(invoiceAttrSchema).default([]),
  }),
});
export const invoiceStatusSchema = z.object({
  status: z.enum(['Open', 'Cancelled', 'Expired', 'Received', 'Paid']),
  invoice: ckbInvoiceSchema,
});
export const newInvoiceSchema = z.object({
  invoice_address: z.string().min(1),
  invoice: ckbInvoiceSchema,
});
export const parsedInvoiceSchema = z.object({ invoice: ckbInvoiceSchema });
export const channelListSchema = z.object({
  channels: z.array(
    z.object({
      channel_id: hash,
      state: z.object({ state_name: z.string() }),
      local_balance: units,
      remote_balance: units,
      funding_udt_type_script: z
        .object({ code_hash: z.string(), hash_type: z.string(), args: z.string() })
        .nullable(),
    }),
  ),
});
export type InvoiceAttr = z.infer<typeof invoiceAttrSchema>;
export type CkbInvoice = z.infer<typeof ckbInvoiceSchema>;
export function invoiceAttr(attrs: InvoiceAttr[], name: keyof InvoiceAttr) {
  return attrs.find((a) => a[name] !== undefined)?.[name] as string | undefined;
}
export function normalizeKey(value: string) {
  return value.replace(/^0x/, '').toLowerCase();
}
export function assertInvoiceIdentity(
  value: CkbInvoice,
  expectedHash: string,
  expectedAmount: bigint,
  expectedPayee: string,
  now = Date.now(),
  options: { allowExpired?: boolean } = {},
) {
  if (value.data.payment_hash !== expectedHash || BigInt(value.amount) !== expectedAmount)
    throw new AppError(409, 'The invoice amount or payment hash does not match.');
  const script = invoiceAttr(value.data.attrs, 'udt_script');
  assertSusdScript(script, 'invoice asset');
  const payee = invoiceAttr(value.data.attrs, 'payee_public_key');
  if (!payee || normalizeKey(payee) !== normalizeKey(expectedPayee))
    throw new AppError(409, 'The invoice payee is not the configured recipient.');
  const timestamp = value.data.timestamp ? Number(BigInt(value.data.timestamp)) : NaN;
  const expiry = invoiceAttr(value.data.attrs, 'expiry_time');
  if (!Number.isSafeInteger(timestamp) || !expiry || Number(BigInt(expiry)) <= 0)
    throw new AppError(409, 'The invoice timestamp or expiry is invalid.');
  if (!options.allowExpired && timestamp + Number(BigInt(expiry)) * 1000 <= now)
    throw new AppError(409, 'The invoice is invalid or has expired.');
  return script as string;
}
export function testnetConfig(env: NodeJS.ProcessEnv = process.env): TestnetConfig | null {
  const sender = env.FIBER_TESTNET_SENDER_RPC_URL,
    recipient = env.FIBER_TESTNET_RECIPIENT_RPC_URL;
  if (!sender || !recipient) return null;
  for (const value of [sender, recipient]) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new AppError(503, 'The testnet RPC configuration is invalid.');
    }
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !['http:', 'https:'].includes(url.protocol) ||
      (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    )
      throw new AppError(
        503,
        'Use loopback HTTP or HTTPS RPC URLs. Put credentials in the server token variables, not the URL.',
      );
  }
  return {
    sender: { url: sender, token: env.FIBER_TESTNET_SENDER_TOKEN },
    recipient: { url: recipient, token: env.FIBER_TESTNET_RECIPIENT_TOKEN },
  };
}
export function testnetReadiness(env: NodeJS.ProcessEnv = process.env) {
  try {
    return testnetConfig(env)
      ? {
          configured: true,
          reason:
            'Endpoints configured, not yet verified. This demo can read an existing testnet payment from both nodes. It cannot send funds.',
        }
      : {
          configured: false,
          reason:
            'No running testnet setup is configured. A real Fiber result and recipient conversion route are still missing.',
        };
  } catch {
    return {
      configured: false,
      reason:
        'Testnet endpoint configuration needs correction on the server. No payment can be verified.',
    };
  }
}
export const callRpc: RpcCall = async (endpoint, method, params) => {
  let response: Response;
  try {
    response = await fetch(endpoint.url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        'Content-Type': 'application/json',
        ...(endpoint.token ? { Authorization: `Bearer ${endpoint.token}` } : {}),
      },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
    });
  } catch {
    throw new AppError(
      503,
      'Could not contact the configured Fiber node. Check connectivity and server credentials. The payment outcome is not verified; no payment was retried.',
    );
  }
  if (!response.ok)
    throw new AppError(
      503,
      'The configured Fiber node rejected the request. The payment outcome is not verified; no payment was retried.',
    );
  const reader = response.body?.getReader();
  if (!reader)
    throw new AppError(
      503,
      'The configured Fiber node returned an empty response. The payment outcome is not verified; no payment was retried.',
    );
  let size = 0,
    text = '';
  const decoder = new TextDecoder();
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 1_000_000) {
      await reader.cancel();
      throw new AppError(503, 'The Fiber node response was too large. No payment was retried.');
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text + decoder.decode()) as Record<string, unknown>;
  } catch {
    throw new AppError(
      503,
      'The configured Fiber node returned an unreadable response. The payment outcome is not verified; no payment was retried.',
    );
  }
  if (body.id !== 1 || body.jsonrpc !== '2.0' || body.result === undefined)
    throw new AppError(
      503,
      'The configured Fiber node returned an invalid response. The payment outcome is not verified; no payment was retried.',
    );
  if (body.error)
    throw new AppError(
      503,
      'The configured Fiber node could not confirm this payment. The outcome is not verified; no payment was retried.',
    );
  return body.result;
};
export const readRpc = callRpc;
export async function verifyTestnetPayment(
  rawHash: unknown,
  config: TestnetConfig | null,
  rpc: RpcRead = readRpc,
): Promise<Omit<FiberObservation, 'id'>> {
  const paymentHash = hash.parse(rawHash);
  if (!config) throw new AppError(503, testnetReadiness({}).reason);
  try {
    const [sender, recipient] = await Promise.all([
      rpc(config.sender, 'node_info', []),
      rpc(config.recipient, 'node_info', []),
    ]).then((values) => values.map((v) => nodeInfoSchema.parse(v)));
    if (
      [sender, recipient].some(
        (n) =>
          n.chain_hash !== CKB_TESTNET_GENESIS ||
          !/^(?:fnn\/)?v?0\.10\.1(?:$|[\s(])/.test(n.version),
      )
    )
      throw new AppError(
        409,
        'Both nodes must use the inspected Fiber v0.10.1 release on CKB testnet. Mainnet and devnet evidence are not accepted.',
      );
    if (normalizeKey(sender.pubkey) === normalizeKey(recipient.pubkey))
      throw new AppError(409, 'Configure distinct sender and recipient nodes.');
    const [sent, received] = await Promise.all([
      rpc(config.sender, 'get_payment', [{ payment_hash: paymentHash }]).then((v) =>
        paymentSchema.parse(v),
      ),
      rpc(config.recipient, 'get_invoice', [{ payment_hash: paymentHash }]).then((v) =>
        invoiceStatusSchema.parse(v),
      ),
    ]);
    if (
      sent.payment_hash !== paymentHash ||
      received.invoice.data.payment_hash !== paymentHash ||
      BigInt(received.invoice.amount) === 0n
    )
      throw new AppError(
        409,
        'The node records do not describe the same non-zero testnet payment.',
      );
    const start = Number(BigInt(sent.created_at)),
      end = Number(BigInt(sent.last_updated_at));
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start > end ||
      end > Date.now() + 60000
    )
      throw new AppError(409, 'The node payment timestamps are not valid.');
    const networkSuccess = sent.status === 'Success' && received.status === 'Paid';
    return {
      checkedAt: new Date().toISOString(),
      paymentHash,
      network: 'testnet',
      senderStatus: sent.status,
      recipientStatus: received.status,
      networkSuccess,
      invoiceAmountUnits: BigInt(received.invoice.amount).toString(),
      feeUnits: BigInt(sent.fee).toString(),
      networkSeconds: networkSuccess ? (end - start) / 1000 : null,
      source: 'configured_nodes',
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      409,
      'Node responses do not match the pinned testnet RPC contract. No successful payment has been recorded.',
    );
  }
}
