# Fiber integration boundary

## Current evidence — 2026-12-18

A real **2.00 SUSD** payment between two controlled local Fiber v0.10.1 nodes on
CKB testnet has been independently rechecked. The sender reports `Success`, the
recipient reports `Paid`, and the payment hash, amount, exact asset and payee agree.
The patched application refresh also passed against these real responses using a
disposable backup of the isolated QA database. It preserved `received` and left
usable funds unset. See [the evidence and test record](fiber-p0-verification.md).

Earlier inspection documents describe the environment before this evidence was
available. The application's default database has no automatic copy of the QA payment.
The proof does not establish a public route, real supplier acceptance, fiat conversion,
withdrawal, savings, or mainnet readiness.

The RPC contract is pinned to the
[official Fiber v0.10.1 reference](https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/rpc/README.md).

## Implemented payment boundary

`PaymentProvider` reports capabilities. `ManualPaymentProvider` records externally
executed activity. `FiberPaymentProvider` enables the dedicated execution action when
both server-side endpoints are configured; configuration alone is not a health check.
The generic provider execute endpoint directs the caller to the approved payment action.

`server/providers/fiber-executor.ts` performs the testnet payment workflow:

1. Require an approved outgoing SUSD payment and compatible testnet nodes. Check
   optional configured node identities and sufficient ready SUSD channel balance.
2. Create and validate the recipient invoice: testnet currency, exact SUSD script,
   amount, payment hash, payee and expiry.
3. Persist the payment hash, amount and both node identities before sending. A
   concurrent submit cannot claim the same record version and send again.
4. Send once. A response or timeout alone does not establish success or failure.
5. Read both nodes and validate both responses before interpreting their statuses.
   Only matching `Success` and `Paid` can populate network receipt. A validation
   error or conflicting statuses cannot authorize a retry.
6. Recheck the saved hash on the saved node identities. A newer record version cannot
   be overwritten by an older verification request. A successful recheck preserves
   separately recorded usable funds and original receipt timestamps.

The application stores `none`, `pending`, `uncertain`, `succeeded` and `failed` as
execution states. `pending` is persisted before the network call, so it can also mean
submission was interrupted. It must be checked, not blindly resent. An `Inflight`/`Open`
observation currently becomes `uncertain`: this means unconfirmed, not verified failure.
A failure requires a validated sender `Failed` and an unpaid recipient invoice
(`Open`, `Cancelled` or `Expired`).

The business lifecycle remains distinct. `received` is confirmed testnet receipt;
`available` requires a separate usability observation. Fee reconciliation is a separate
operation. A network receipt does not populate USD comparisons or prove fiat settlement.

SUSD here is **Sapa USD on CKB testnet**, not USD, RUSD or a mainnet asset. Its exact
script and eight decimals are pinned in `fiber-susd.ts`. Business amounts use two
decimals, scaled with integer arithmetic to network units. No foreign exchange occurs.

The separate supplier comparison screen remains read-only. It can read an existing
payment's status without sending one; its USD route estimates are not measured savings.

## Configuration and remaining architecture

Use `.env.example` for server-only endpoints, optional authorization tokens and expected
node identities. Configuring endpoints enables test-asset execution. Keep RPC private;
do not treat an unrelated public node as the company's wallet.

The current configuration has one sender and one recipient. It does not provision a
company treasury wallet or a distinct wallet for each supplier. Wallet infrastructure,
payment orchestration and fiat funding/withdrawal remain separate responsibilities.

The intended wallet integration is replaceable: a provider boundary should expose
wallet creation, identity/address, balances and channel preparation without putting
Keyway types in business records or approval rules. Payment verification must continue
to validate the recorded asset, amount, recipient and attempt independently of which
wallet provider is selected. An optional Keyway email-wallet adapter is now installed
behind the connection interface in `src/wallet/`. It is enabled with `KEYWAY_APP_ID`;
it does not replace the company payment executor or bind wallets to suppliers.
See [wallet setup and verification limits](keyway-wallet.md).

Before extending beyond this controlled demo:

- Verify Keyway's compatibility with this exact token and give each supplier a
  separately verified receiving identity.
- Establish company custody, funding, channel liquidity and recovery procedures.
- Add an operational worker/outbox and crash-recovery coverage beyond the existing
  persisted attempt and manual recheck. Never resend after an ambiguous timeout.
- Integrate real acquisition/conversion quotes and withdrawals with independent
  supplier acceptance and reconciliation evidence.
- Complete mobile QA and a fresh browser run after the final code changes.
