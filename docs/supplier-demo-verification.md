# Supplier demo verification

Historical comparison-screen verification. For the later real SUSD testnet payment
and payment-execution fixes, see [P0 verification on 18 December](fiber-p0-verification.md).

Completed 16 December 2026. This record covers the focused supplier comparison,
not every feature or claim in the repository.

## Passed

- `npm run test:demo`: **19 tests passed**, no failures/skips. This includes current
  currency/fee-agreement regressions and the supplier-comparison tests.
- `npm run build`: TypeScript validation and Vite production build passed.
- Prettier check for the new comparison/verifier/tests passed.
- `git diff --check`: passed at the final review.
- Comparison persistence: reopened a temporary physical SQLite database and recovered
  the saved scenario. No live orders, payments, or live audit entries were created.
- Duplicate example creation returns the existing comparison. Stale saves fail with
  a conflict instead of overwriting another employee's changes.
- Unknown versus zero: an incomplete route has no total or saving; explicit zero
  needs an explanatory note. A more expensive hypothetical Fiber route is displayed
  as more expensive. Changing to asset-only receipt suppresses an unmatched comparison.
- Partial hypothetical receipt: USD 9,000 usable against USD 9,800 leaves USD 800.
- HTTP route protection: actual Express middleware was exercised **in-process** using
  Node request/response objects and a memory stream, without a listening socket.
  Unauthenticated reads, wrong-origin writes, approver writes, and invalid hashes were
  rejected; finance could create the example; approvers could read it.
- Verifier unit tests: mocked v0.10.1 RPC responses confirmed matching hashes and
  sender `Success` plus recipient `Paid`; pending, one-sided, failed, wrong-network,
  wrong-version, mismatched-hash and malformed responses did not become success.
  Payment secrets were excluded from the stored observation. These tests are not
  network-payment evidence and do not seed successful observations into the app.

The in-process HTTP harness initially timed out on asynchronous error handling because
it did not mark the request message complete. It was corrected to match Node's HTTP
parser lifecycle, then the route-security test passed. This was a test-harness issue.

## Blocked or not performed

- **Real Fiber transfer:** neither old FiberOps RPC endpoint (`127.0.0.1:8227`, `:8237`)
  accepted a connection. The existing binary reports `v0.9.0-rc5`, not v0.10.1.
  No other configured funded nodes were found for this application. No payment was sent.
- **TCP HTTP suite:** the initial `npm test` attempt failed at local `listen` with
  `EPERM`. The passing focused command above does not claim the TCP suite passed.
- **Browser acceptance:** a separate agent-browser session could not start its local
  socket (`Operation not permitted`). Doctor confirmed the bind restriction. No fresh
  desktop/mobile browser interaction or accessibility result is claimed for this page.
- **Usable supplier money:** no asset acceptance, acquisition quote, conversion service,
  bank withdrawal, or production payment was verified.
- **Deployment/video:** no production deployment or completed real-payment video.

The current application server must be restarted to load the new backend routes.
The existing server was not terminated, and business records were not altered for testing.

## Remaining acceptance checks for a suitable environment

1. Restart the app; open Demo records → Supplier route demo and load the example.
2. Save estimates; reload and confirm persistence. Try a blank cost and explicit zero.
3. Test stale edits in two browser tabs and verify the entered data is preserved.
4. Check keyboard navigation and mobile layout, particularly the comparison table and
   collapsed estimate fields. Test the approver view as read-only.
5. Operate funded v0.10.1 testnet nodes, perform an actual small test transfer outside
   this read-only verifier, and check its hash from both nodes in the demo.
6. Record the network evidence without translating test tokens to USD or marking the
   fictional business obligation paid. Independently validate any future usable-fiat route.

Until the real network and user-interface checks are completed, describe the result as
an implemented and tested comparison workflow with an **unverified real testnet path**.
