import { createContext, useContext } from 'react';

// The product depends on this connection interface, not on a particular wallet SDK.
// Connecting creates or recovers an account through the provider's email flow.
export interface WalletConnection {
  configured: boolean;
  status: 'unconfigured' | 'loading' | 'disconnected' | 'connected' | 'error';
  address: string | null;
  balance: bigint | null;
  refreshing: boolean;
  fiberStatus: 'stopped' | 'starting' | 'running' | 'error';
  channelCount: number;
  error: string | null;
  fiberError: string | null;
  connect: () => void;
  disconnect: () => Promise<void>;
  refreshBalance: () => Promise<void>;
  startFiber: () => Promise<void>;
}

export const disconnectedWallet: WalletConnection = {
  configured: false,
  status: 'unconfigured',
  address: null,
  balance: null,
  refreshing: false,
  fiberStatus: 'stopped',
  channelCount: 0,
  error: null,
  fiberError: null,
  connect: () => {},
  disconnect: async () => {},
  refreshBalance: async () => {},
  startFiber: async () => {},
};
export const WalletContext = createContext<WalletConnection>(disconnectedWallet);
export const useWallet = () => useContext(WalletContext);
