import { AppError } from '../database.js';

// Independently verified from published SUSD config + live testnet invoice (pudge-testnet).
// Test-only asset. NOT USD, NOT RUSD, NOT Fibt settlement, NOT mainnet.
export const SUSD = {
  name: 'Sapa USD',
  symbol: 'SUSD',
  decimals: 8,
  network: 'pudge-testnet',
  codeHash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hashType: 'type' as const,
  args: '0x6ff0537e5c2510e58ecf8c82766d42e8ff281c993a90189b85178ba6ee19cdc000000000',
  typeScript: {
    code_hash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
    hash_type: 'type' as const,
    args: '0x6ff0537e5c2510e58ecf8c82766d42e8ff281c993a90189b85178ba6ee19cdc000000000',
  },
} as const;

export type ScriptLike = {
  code_hash?: unknown;
  codeHash?: unknown;
  hash_type?: unknown;
  hashType?: unknown;
  args?: unknown;
};

function scriptMatches(value: ScriptLike): boolean {
  const codeHash = value.code_hash ?? value.codeHash;
  const hashType = value.hash_type ?? value.hashType;
  return (
    typeof codeHash === 'string' &&
    codeHash.toLowerCase() === SUSD.codeHash &&
    String(hashType).toLowerCase() === SUSD.hashType &&
    typeof value.args === 'string' &&
    value.args.toLowerCase() === SUSD.args
  );
}

// Decode only the molecule Script shape seen in Fiber invoice udt_script attributes.
export function decodeInvoiceUdtScript(value: unknown): ScriptLike | null {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]+$/.test(value)) return null;
  const bytes = Buffer.from(value.slice(2), 'hex');
  if (bytes.length < 53) return null;
  const total = bytes.readUInt32LE(0);
  const codeOffset = bytes.readUInt32LE(4);
  const hashOffset = bytes.readUInt32LE(8);
  const argsOffset = bytes.readUInt32LE(12);
  if (total !== bytes.length || codeOffset !== 16 || hashOffset !== 48 || argsOffset !== 49)
    return null;
  const hashType = bytes[48] === 0 ? 'data' : bytes[48] === 1 ? 'type' : null;
  const argsLength = bytes.readUInt32LE(49);
  if (!hashType || 53 + argsLength !== bytes.length) return null;
  return {
    code_hash: `0x${bytes.subarray(16, 48).toString('hex')}`,
    hash_type: hashType,
    args: `0x${bytes.subarray(53, 53 + argsLength).toString('hex')}`,
  };
}

export function isSusdScript(value: unknown): boolean {
  if (typeof value === 'string') return scriptMatches(decodeInvoiceUdtScript(value) || {});
  return !!value && typeof value === 'object' && scriptMatches(value as ScriptLike);
}

export function assertSusdScript(value: unknown, source = 'asset'): void {
  if (!isSusdScript(value)) {
    throw new AppError(
      409,
      `Unsupported ${source}. Only the independently verified SUSD test asset is allowed.`,
    );
  }
}

export function hexUnits(value: bigint): string {
  if (value < 0n) throw new AppError(400, 'Amount cannot be negative.');
  return `0x${value.toString(16)}`;
}

export function decimalUnits(value: bigint | string): string {
  const units = typeof value === 'bigint' ? value : BigInt(value);
  if (units < 0n) throw new AppError(400, 'Amount cannot be negative.');
  const base = 10n ** BigInt(SUSD.decimals);
  const whole = units / base;
  const fraction = (units % base).toString().padStart(SUSD.decimals, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
