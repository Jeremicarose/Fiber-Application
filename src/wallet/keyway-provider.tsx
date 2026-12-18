import { useState, type ReactNode } from 'react';
import { KeyWayProvider, useCkbWallet, useFiber, useKeyWay } from '@ckb-keyway/react';
import { WalletContext, type WalletConnection } from './context.js';

function KeywayConnection({ children }: { children: ReactNode }) {
  const auth = useKeyWay();
  const account = useCkbWallet();
  const fiber = useFiber();
  const [actionError, setActionError] = useState<string | null>(null);
  async function perform(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'The wallet request could not be completed.',
      );
    }
  }
  const connection: WalletConnection = {
    configured: true,
    status:
      !auth.ready || account.status === 'loading'
        ? 'loading'
        : account.error
          ? 'error'
          : auth.authenticated && account.address
            ? 'connected'
            : 'disconnected',
    address: auth.authenticated ? (account.address ?? null) : null,
    balance: auth.authenticated ? (account.balance ?? null) : null,
    refreshing: account.refreshing,
    fiberStatus: fiber.status,
    channelCount: fiber.channels.length,
    error: actionError || account.error?.message || null,
    fiberError: fiber.error?.message || null,
    connect: () => {
      setActionError(null);
      auth.login();
    },
    disconnect: () => perform(auth.logout),
    refreshBalance: () => perform(account.refreshBalance),
    startFiber: () => perform(fiber.start),
  };
  return <WalletContext.Provider value={connection}>{children}</WalletContext.Provider>;
}

export default function KeywayWalletProvider({
  appId,
  children,
}: {
  appId: string;
  children: ReactNode;
}) {
  return (
    <KeyWayProvider
      appId={appId}
      appName="Akeenah Flow"
      theme="light"
      fiberNode="hosted"
      autoStartFiber
    >
      <KeywayConnection>{children}</KeywayConnection>
    </KeyWayProvider>
  );
}
