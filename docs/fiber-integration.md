# Fiber integration boundary

## What was verified

The initial repository contained no SDK, payment example, RPC configuration or credentials.
No actual testnet node, supported asset, channel liquidity, supplier address or acceptance
was supplied. Therefore **no Fiber transaction was attempted or simulated**.

Official sources inspected on 2026-12-15:

- [Nervos Fiber repository](https://github.com/nervosnetwork/fiber)
- [Official invoice guide](https://www.fiber.world/docs/concept/payments/invoice-guide)

The guide documents invoice creation and payment/status operations, with network-specific
invoice identifiers and token configuration. Documentation alone does not verify that these
capabilities work in this application's environment. No RPC calls or SDK responses have
been invented. No SDK is installed merely to make the integration appear complete.

## Implemented boundary

`PaymentProvider` exposes capabilities and an execution boundary.
`ManualPaymentProvider` allows recording externally executed activity; execution is rejected.
`FiberPaymentProvider` advertises no verified capabilities and rejects execution with HTTP
503 and a specific explanation. Frontend settings display the same capability state.
Fiber is not offered as an executable payment method. The API also rejects attempts to
store fiat-denominated records under an invented Fiber method.

## Work needed before enabling Fiber

1. Select and pin an official SDK/node release. Match its generated RPC/types and docs.
2. Verify an actual testnet node, funded channels and usable route; keep node access and
   secrets server-side. Do not send requests to a public node to pretend the business owns it.
3. Specify the real network and asset identifier, decimals and token type script if needed.
   Extend the amount model for digital assets; do not reuse two-decimal fiat amounts.
4. Obtain supplier acceptance and independent-conversion evidence for that exact asset/network.
5. Verify invoice creation, expiry, execution, authoritative status queries and failure paths
   against the pinned environment. Store provider identifiers and raw _non-secret_ evidence.
6. Add durable idempotency, an outbox/worker, timeouts, retries and recovery after a crash
   between execution and database persistence. Never resend blindly after an ambiguous timeout.
7. Require authoritative terminal success for network settlement. Maintain a separate business
   record for recipient confirmation and usable funds. RPC acceptance is not settlement.
8. Exercise failure, expiry, asset/network mismatch and duplicate-submit tests in testnet before
   exposing execution. Keep testnet records distinct from real business settlement.

Fiat conversion, off-ramping, funding and banking arrangements remain separate services
and business agreements. Fiber does not resolve approval delays or provide working capital.
