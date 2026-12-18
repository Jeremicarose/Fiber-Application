import { useState } from 'react';
import { Copy, RefreshCw, WalletCards } from 'lucide-react';
import { formatCkb } from '../../shared/wallet.js';
import { ErrorBox } from '../ui.js';
import { useWallet } from './context.js';
import './wallet.css';

export function WalletPage({
  publicView = false,
  admin = false,
}: {
  publicView?: boolean;
  admin?: boolean;
}) {
  const wallet = useWallet();
  const [copyMessage, setCopyMessage] = useState('');
  return (
    <section
      className={`wallet-page${publicView ? ' wallet-public' : ''}`}
      aria-labelledby="wallet-title"
    >
      {publicView && (
        <a href="#today" className="wallet-back">
          ← Employee sign-in
        </a>
      )}
      <header className="wallet-heading">
        <WalletCards size={30} aria-hidden="true" />
        <div>
          <h1 id="wallet-title">Your wallet</h1>
          <p>Sign in with your email to create or recover your CKB account.</p>
        </div>
        <span className="badge">CKB testnet</span>
      </header>
      <p className="wallet-scope">
        Test assets only. This wallet does not hold bank USD or KES. Company payment approvals
        remain in your employee workspace.
      </p>
      <ErrorBox error={wallet.error || ''} />
      {!wallet.configured ? (
        <div className="wallet-setup">
          <h2>Email wallet sign-in needs setup</h2>
          <p>
            Your administrator needs to register Akeenah Flow with Keyway before wallets can be
            created here.
          </p>
          {(admin || publicView) && (
            <details className="more-details">
              <summary>Administrator setup</summary>
              <div className="more-content">
                <p>
                  Register the app in the{' '}
                  <a href="https://ckbkeyway.dev/dashboard" target="_blank" rel="noreferrer">
                    Keyway developer console
                  </a>{' '}
                  and allow this website’s exact origin.
                </p>
                <p>
                  Set the public app ID as <code>KEYWAY_APP_ID</code> in the server’s{' '}
                  <code>.env</code>, then restart the server.
                </p>
                <p>
                  This site’s origin: <code>{window.location.origin}</code>
                </p>
              </div>
            </details>
          )}
        </div>
      ) : wallet.status === 'connected' ? (
        <>
          <div className="wallet-account">
            <div>
              <span className="wallet-label">Wallet balance</span>
              <strong className="wallet-balance">
                {wallet.balance === null ? 'Balance not available' : formatCkb(wallet.balance)}
              </strong>
            </div>
            <button
              className="button"
              disabled={wallet.refreshing}
              onClick={() => void wallet.refreshBalance()}
            >
              <RefreshCw size={16} />
              {wallet.refreshing ? 'Refreshing…' : 'Refresh balance'}
            </button>
          </div>
          <div className="wallet-address">
            <label htmlFor="wallet-address">Your testnet receiving address</label>
            <div>
              <input
                id="wallet-address"
                readOnly
                value={wallet.address || ''}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(wallet.address!);
                    setCopyMessage('Address copied.');
                  } catch {
                    setCopyMessage('Select the address and copy it manually.');
                  }
                }}
              >
                <Copy size={16} />
                Copy address
              </button>
            </div>
            <p role="status" className="muted">
              {copyMessage}
            </p>
          </div>
          <div className="wallet-fiber">
            <h2>Fiber connection</h2>
            <p>
              {wallet.fiberStatus === 'running'
                ? `Your hosted node is online. ${wallet.channelCount} payment ${wallet.channelCount === 1 ? 'channel' : 'channels'} reported.`
                : wallet.fiberStatus === 'starting'
                  ? 'Starting your hosted Fiber node…'
                  : 'Your Fiber node is not connected.'}
            </p>
            <ErrorBox error={wallet.fiberError || ''} />
            {wallet.fiberStatus !== 'running' && (
              <button
                className="button"
                disabled={wallet.fiberStatus === 'starting'}
                onClick={() => void wallet.startFiber()}
              >
                Connect Fiber
              </button>
            )}
            <p className="muted">
              A wallet needs a funded, compatible channel before it can send Fiber payments. SUSD
              token-channel support through Keyway still needs verification.
            </p>
          </div>
          <button className="button" onClick={() => void wallet.disconnect()}>
            Disconnect wallet
          </button>
        </>
      ) : (
        <div className="wallet-connect">
          <h2>An account for your email</h2>
          <p>
            Keyway sends a verification code to your email. Signing in creates your wallet, or opens
            the same wallet you used before. No browser extension is needed.
          </p>
          <button
            className="button primary"
            disabled={wallet.status === 'loading'}
            onClick={wallet.connect}
          >
            {wallet.status === 'loading' ? 'Loading wallet…' : 'Connect wallet with email'}
          </button>
        </div>
      )}
      <p className="wallet-disclosure">
        Wallet service provided by Keyway. Experimental, unaudited testnet infrastructure.
      </p>
    </section>
  );
}
