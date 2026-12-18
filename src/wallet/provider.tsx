import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { api } from '../api.js';
import type { WalletConfig } from '../../shared/wallet.js';
import { disconnectedWallet, WalletContext } from './context.js';

const KeywayWalletProvider = lazy(() => import('./keyway-provider.js'));

class WalletBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function AppWalletProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<WalletConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api<WalletConfig>('/wallet/config')
      .then((value) => {
        if (active) setConfig(value);
      })
      .catch(() => {
        if (active)
          setError('Wallet configuration could not be loaded. Reload this page to try again.');
      });
    return () => {
      active = false;
    };
  }, []);
  if (!config && !error)
    return (
      <div className="initial-loading" role="status">
        Opening Akeenah Flow…
      </div>
    );
  const fallback = (message: string | null) => (
    <WalletContext.Provider value={{ ...disconnectedWallet, error: message }}>
      {children}
    </WalletContext.Provider>
  );
  if (!config?.appId) return fallback(error);
  return (
    <WalletBoundary
      fallback={fallback('The wallet service could not load. Reload this page to try again.')}
    >
      <Suspense
        fallback={
          <div className="initial-loading" role="status">
            Loading wallet connection…
          </div>
        }
      >
        <KeywayWalletProvider appId={config.appId}>{children}</KeywayWalletProvider>
      </Suspense>
    </WalletBoundary>
  );
}
