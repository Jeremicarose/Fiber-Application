# Fiber route — actual technical/commercial requirements (Akeenah context)

## Status

**No Fiber payment executed or simulated.** Akeenah’s Fiber provider is disabled/fail-closed. [VERIFIED-CODE]

## What Fiber is (and is not) [PROVIDER-DOC general / VERIFIED-CODE constraints]

- Fiber (Nervos) is a payment/channel network for transferring supported digital assets per configured network. Official docs describe invoice creation and payment/status operations (network-specific). [PROVIDER-DOC: Fiber repo + invoice guide, per `docs/fiber-integration.md`]
- Fiber **does NOT** automatically provide: fiat conversion, bank withdrawals, FX liquidity, supplier acceptance, credit, or payment guarantees. [VERIFIED-CODE/docs]
- A successful network transfer ≠ fiat received ≠ funds usable by recipient.

## Current implementation boundary [VERIFIED-CODE]

- `FiberPaymentProvider`: `recordExternal/createRequest/execute/trackNetworkStatus = false`; reason “no installed and verified Fiber SDK, testnet node, asset configuration or funded channel. No Fiber transaction has been executed.” `execute()` → 503.
- Manual provider records externally executed activity only. No fiat/Fiber send capability.
- Required before enabling (from docs): pin official SDK/node release; verified testnet node + funded channels + route; real network/asset id/decimals/token script; supplier acceptance+independent-conversion evidence for exact asset/network; verified invoice/expiry/execute/authoritative status/failure paths; durable idempotency/outbox/recovery; authoritative terminal success; separate business record for recipient confirmation + usable funds; failure/expiry/mismatch/duplicate tests on testnet.

## End-to-end step map (complete route to “usable funds”)

| Step | What                                                               | Who                     | Cost                                            | Time                                |                         Supported now? | Risk/notes                                       | Evidence                                       |
| ---- | ------------------------------------------------------------------ | ----------------------- | ----------------------------------------------- | ----------------------------------- | -------------------------------------: | ------------------------------------------------ | ---------------------------------------------- |
| S1   | Acquire required digital asset (fiat→asset)                        | Akeenah (or agent)      | exchange fee + spread + slippage                | minutes–days (KYC/liquidity)        |                                     No | FX/liquidity/counterparty/compliance             | UNKNOWN                                        |
| S2   | Fund/ensure Fiber channel liquidity (open/top-up)                  | Akeenah ops             | on-chain fees + capital lockup/opportunity cost | minutes–hours (on-chain confirms)   |                                     No | liquidity mis-sizing; stuck funds                | UNKNOWN                                        |
| S3   | Create/receive Fiber invoice (correct network/asset/amount/expiry) | Akeenah↔supplier/system | none/minor                                      | seconds                             |                         No (not wired) | asset/network mismatch; expiry                   | PROVIDER-DOC concept; not verified here        |
| S4   | Initiate Fiber payment                                             | Akeenah node            | network/route fee (if any)                      | seconds (if liquid route)           |                                     No | route failure, timeout ambiguity                 | UNKNOWN in prod                                |
| S5   | Payment settles on Fiber (network)                                 | network                 | included                                        | sub-sec/seconds (claimed generally) |                                     No | not authoritative until verified; testnet ≠ prod | PROVIDER-DOC general; NOT verified for Akeenah |
| S6   | Supplier receives asset (custody/control)                          | supplier                | none                                            | ~S5                                 |                                     No | supplier must accept exact asset/network         | UNKNOWN                                        |
| S7   | Supplier converts asset→fiat (if needed)                           | supplier/off-ramp       | conversion fee + spread                         | minutes–days                        |                                     No | corridor liquidity/compliance; unavailable pairs | UNKNOWN                                        |
| S8   | Supplier withdraws to bank/mobile money & funds become usable      | supplier/bank           | withdrawal/bank fees                            | hours–days                          |                                     No | banking hours/holds; off-ramp access             | UNKNOWN                                        |
| S9   | Reconcile/confirm usable receipt                                   | both                    | ops time                                        | variable                            | Partially (manual record fields exist) | evidence quality                                 | VERIFIED-CODE (recording)                      |

**Critical:** only S3–S6 are “Fiber-ish”; S1,S2,S7,S8 are external and often dominate cost/time/risk.

## Capability/risk checklist

- Technically supported (in general docs): invoicing/payment/status. [PROVIDER-DOC]
- Available on relevant network for Akeenah’s asset/corridor: **UNKNOWN**.
- Channel liquidity available: **UNKNOWN**.
- Third-party services required (on/off-ramp, custody, node hosting): **LIKELY YES**. [ASSUMPTION]
- Compliance/counterparty/operational risk: asset volatility, sanctions/KYC/AML, custody/key loss, route/liquidity failure, off-ramp failure, accounting treatment. **UNKNOWN/UNASSESSED**.
- Production readiness: **NO**. [VERIFIED-CODE]

## What must be verified before any pilot

1. Exact asset (stablecoin?) & network both parties can use; decimals/fees.
2. Regulated on-ramp (Akeenah) + off-ramp (supplier) for corridor/currency, with quotes.
3. Funded channels / liquidity path and failure modes.
4. End-to-end timed dry run (testnet for mechanics; real-value pilot for economics) with recorded evidence.
5. Supplier confirms usable funds in their currency.
