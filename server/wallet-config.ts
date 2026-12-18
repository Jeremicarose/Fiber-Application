import type { WalletConfig } from '../shared/wallet.js';

export function walletConfig(env: NodeJS.ProcessEnv = process.env): WalletConfig {
  const id = env.KEYWAY_APP_ID?.trim() || '';
  return {
    provider: 'keyway',
    appId: /^keyway_[A-Za-z0-9_-]{1,120}$/.test(id) ? id : null,
    network: 'ckb-testnet',
  };
}

export function contentSecurityPolicy(walletEnabled: boolean): string {
  // Keyway's built-in email dialogs use inline styles. Scripts remain self-only.
  const styles = walletEnabled ? "'self' 'unsafe-inline'" : "'self'";
  const connections = walletEnabled
    ? "'self' https://api.ckbkeyway.dev https://testnet.ckbapp.dev https://testnet.ckb.dev"
    : "'self'";
  return `default-src 'self'; script-src 'self'; style-src ${styles}; img-src 'self' data:; connect-src ${connections}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
}
