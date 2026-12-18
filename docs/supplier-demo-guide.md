# Demonstrating one supplier payment

## Start

Use Node 22.13+ and the existing dependencies. After updating the code, restart the
application with `npm run dev`. The backend does not hot-reload on a frontend refresh.
Sign in, choose **Demo records**, then **Supplier route demo**.

Select **Load fictional example**. It creates one persistent demo comparison,
not two debts or executed payments. Repeated clicks do not create another example.

## What to show

1. **The business question:** for the same supplier obligation, what does each route
   cost and when does the supplier have usable funds?
2. **The fictional bank baseline:** USD 9,800 obligation, USD 245 additional charges,
   48 hours from approval to usable money. The displayed USD 10,045 is the assumed
   principal plus cost, not a bank quote or recorded debit.
3. **Unknown Fiber costs:** the complete total and difference remain unavailable.
   The transfer fee alone is not an end-to-end answer.
4. **Change an assumption:** open the Fiber estimate editor. Enter an amount and basis
   for each applicable cost. Enter zero explicitly, with a basis, for a step assumed
   unnecessary. Save. The result may be cheaper or more expensive under these assumptions;
   neither outcome becomes proof of savings.
   Choosing direct asset acceptance suppresses the relative comparison: a bank-USD
   result and an asset-only result are not the same recipient outcome.
5. **Optional fictional receipt:** record a sample usable amount and reference in the
   route's simulated-confirmation section. A partial amount leaves a visible hypothetical
   shortfall. This is separate from real payment records and testnet evidence.
6. **Technical evidence:** show the testnet verification panel. If no actual payment has
   been verified, say so. Do not substitute a screenshot or unit-test fixture for a transfer.

## Verifying a real testnet payment, when the environment is ready

This app currently **does not execute** Fiber payments. Use separately operated,
funded v0.10.1 testnet nodes and the official node tooling to conduct a small test.
Do not send production assets or treat the test as USD 9,800.

Set the server-only variables shown in `.env.example`: sender RPC, recipient RPC,
and authorization tokens if the nodes require them. Restart the app. RPC endpoints
must be local HTTP or HTTPS and must not contain credentials in the URL. Do not
place tokens in browser variables or source control.

Enter the existing payment hash and choose **Verify testnet evidence**. The backend
reads both nodes. It stores an observation only after checking the response formats,
network, version, matching hash, and statuses. Merely configuring endpoints does not
mean the nodes are reachable or the payment succeeded.

The observed amount/fee are smallest units of the invoice asset. The displayed network
duration is the sender record's creation-to-last-update interval, not acquisition,
off-ramping, or bank availability time. No USD exchange value is inferred.

If the node is unreachable or the result is ambiguous, the app reports a verification
problem. It never resends a payment. A previously saved check remains dated historical
evidence; it is not a promise of current node availability.

## Honest presentation wording

“This is a fictional supplier-payment comparison. Bank costs and timing are illustrative.
Fiber route costs are itemized assumptions until quotes and actual measurements exist.
The testnet panel [has/has not] verified a small actual test transfer. It does not prove
supplier acceptance, conversion to USD, or faster/cheaper access to usable funds.”

Only choose “has” after an actual successful check. The unresolved business steps are
supplier acceptance, asset availability, conversion/withdrawal providers, and measured
matched costs and timings. A testnet transfer is technical evidence, not real savings.

## Review and persistence

- Finance and administrators can create/edit; approvers can inspect.
- Concurrent updates are rejected rather than silently replacing another employee's work.
- Estimated values need explanations. A receipt needs a fictional reference.
- The demo uses `supplier_comparisons` and `fiber_demo_observations`; ordinary business
  payment tables and live metrics are not altered by these records.
- Restarting the server preserves the comparison and observations. Existing backups
  of the complete SQLite database cover these additive tables too.
