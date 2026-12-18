# Keyway embedded wallet

The app now has a Wallet navigation entry and a “Create or open your wallet with email”
link on the employee sign-in screen. Keyway's email-code flow creates or recovers the
user's CKB testnet account. The wallet page shows its receiving address, on-chain CKB
balance, and hosted Fiber node status. The SDK starts the hosted node after wallet login;
it does not fund a channel or send a payment.
When configured, a newly signed-in employee without a connected wallet is directed to
the wallet screen. Employee authorization still uses the existing workspace session.

## Enable

1. Register Akeenah Flow at <https://ckbkeyway.dev/dashboard>.
2. Allow every exact browser origin used by the app, such as `http://localhost:3000`
   and `http://127.0.0.1:3000` if both are used.
3. Set `KEYWAY_APP_ID=keyway_...` in `.env` and restart the server. This is a public ID;
   no private key or Keyway API secret is needed.
4. Open Wallet and choose **Connect wallet with email**. Complete the emailed code
   directly in Keyway's dialog. A new account starts unfunded.

No app ID is bundled or borrowed from another application. Without configuration the
page explains setup and does not claim to create a wallet. The pinned SDK is
`@ckb-keyway/react@0.2.21`.

## Boundaries

- Wallet sign-in and employee workspace login are separate. A Keyway account does not
  grant company access, an employee role or payment approval rights. The SDK's public
  React hooks do not provide an employee identity-verification contract, so this change
  does not turn client-side wallet state into a trusted application session.
- The connected wallet belongs to the email account used with Keyway. It is not
  automatically the company's treasury or a supplier's verified receiving destination.
- Existing approved supplier payments still use the configured server-side Fiber nodes.
  No execution, amount-scaling, approval or idempotency code is changed by this integration.
- Keyway is experimental and unaudited, supports testnet only, and holds the operational
  keys of its hosted nodes. Token channels remain in preview. This integration does not
  claim verified SUSD channels, USD/KES conversion, withdrawals or mainnet readiness.

`src/wallet/context.tsx` defines the provider-independent connection interface.
Only `keyway-provider.tsx` imports the vendor SDK. The SDK loads when a valid app ID is
configured. `GET /api/wallet/config` returns only the public ID, provider and network.
Production CSP permits the pinned Keyway and CKB testnet endpoints and the styles needed
by Keyway's email dialog; script execution remains restricted to this application.

The UI handles missing configuration, account loading, unknown balance, provider errors,
node startup failure, copy failure and disconnection. Real email-code onboarding requires
the registered app ID and user access to the email inbox; it cannot be claimed from local
mock or unconfigured-screen tests.

## Verification and remaining limits

- All **76 automated tests** passed, including public-config/access-boundary, CSP and
  exact CKB formatting checks. The production build and formatting checks passed.
- Four real-browser checks passed against the production build and CSP: missing-app-ID
  setup, a 390px mobile layout, the actual SDK email dialog, and employee sign-in routing
  to the Wallet screen. The configured UI check used a test-only app ID with provider
  requests blocked. No email code or payment was sent.
- A real registered app ID has not yet been supplied, so actual email verification,
  account provisioning, balance retrieval and hosted-node startup remain unverified here.
- `npm audit --omit=dev` reports 8 high and 2 low affected-package entries in the SDK's
  dependency tree. These findings remain open. The suggested automatic change would
  downgrade Keyway to an older release; no unverified downgrade or forced audit fix was applied.
- The SDK ships a large optional Fiber runtime chunk. It is split from the application
  bundle; the adapter loads only when Keyway is configured. This is not a production
  readiness or security sign-off.

Sources: [Keyway quickstart](https://docs.ckbkeyway.dev/quickstart),
[published status and limits](https://talk.nervos.org/t/ckb-keyway-email-sign-in-a-ckb-account-and-a-fiber-node-for-every-user-of-your-react-app/11487).
