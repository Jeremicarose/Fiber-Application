export interface WalletConfig {
  provider: 'keyway';
  appId: string | null;
  network: 'ckb-testnet';
}

export function formatCkb(balance: bigint): string {
  const whole = balance / 100_000_000n;
  const fraction = (balance % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '');
  return `${whole.toLocaleString('en-KE')}${fraction ? `.${fraction}` : ''} CKB`;
}
