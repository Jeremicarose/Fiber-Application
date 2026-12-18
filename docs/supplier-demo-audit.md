# Single supplier-payment demo audit

Historical comparison-screen audit. The later controlled SUSD transfer and current
execution checks are recorded in [P0 verification](fiber-p0-verification.md).

Inspected 15–16 December 2026. Scope: one fictional USD 9,800 supplier obligation.
The existing repository already had pending fee-agreement and workflow improvements.
Those changes were retained; no new framework, payment provider partnership, or bank
connection was introduced.

| Area                | Finding                                                                                                                                                       | Work completed / remaining                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer evidence   | Employee-reported workflow; transaction records and purchasing authority unavailable                                                                          | Explicit fictional scenario. No actual Akeenah cost, loss, supplier acceptance, or savings claim.                                                                                           |
| Financial rules     | Fee-agreement tests pass. Core ledger now distinguishes unknown fee observations.                                                                             | Added route-level unknown costs, component explanations, consistent USD comparison, full-cost and shortfall tests. Route assumptions remain separate from ledger balances.                  |
| Fiber               | Application sends no Fiber payments. Local FiberOps endpoints 8227/8237 did not accept connections. Its binary reports v0.9.0-rc5, not the inspected v0.10.1. | Added read-only verifier against pinned RPC definitions. No real testnet transfer has been verified in this work. Running compatible funded nodes and an actual payment are still required. |
| Recipient usability | No verified supplier conversion/withdrawal arrangement                                                                                                        | Supplier needs and assumptions are explicit. Network evidence never supplies a USD value, receipt or usable-bank-funds confirmation.                                                        |
| User experience     | One demo page instead of another broad operations module                                                                                                      | One-click fictional example, side-by-side result, optional estimate editors. Approvers read; finance/admin edit. Browser interaction verification remains blocked in this environment.      |
| Hackathon readiness | Source and reproducible tests exist, but core real Fiber demonstration is missing                                                                             | Added demonstration script and evidence limits. This is not a complete verified Fiber settlement submission yet.                                                                            |

## Evidence boundary

- The sample bank fee is USD 245 and the sample availability time is 48 hours.
  Both are assumptions for a fictional scenario, not measured Akeenah transactions.
- Seven cost components cover acquisition, funding fees, liquidity cost, transfer,
  supplier conversion, withdrawal and other allocated costs. Principal is not a fee.
- Every entered value, including zero, requires an explanatory note. A blank value
  remains unknown. Any missing cost prevents a complete total/difference.
- Costs are expressed in USD estimates. There is no live FX quote. An effective quote
  already including spread must not have that spread added again.
- A simulated supplier receipt may show a fictional remaining amount; it never
  updates real orders/payments. The demo is an additive separate SQLite record.
- All comparisons stay hypothetical even if every estimate is completed. Neither
  route is declared verified, production-available, or cheaper in actual business use.
- Selecting direct asset acceptance changes the recipient outcome. Cost and time
  differences are then suppressed because the bank-USD baseline is not a matched outcome.

## Testnet verifier

`server/providers/fiber-testnet.ts` uses only `node_info`, `get_payment`, and
`get_invoice`. No `send_payment`, invoice creation, or automatic retry exists here.
The contract was checked against:

- https://github.com/nervosnetwork/fiber/blob/v0.10.1/crates/fiber-lib/src/rpc/README.md
- https://github.com/nervosnetwork/fiber/releases/tag/v0.10.1

Both nodes must identify as v0.10.1 and report the CKB testnet genesis hash. The
hash was read with `get_block_hash("0x0")` from https://testnet.ckbapp.dev/:

`0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606`

The sender record must say `Success`, the recipient invoice `Paid`, and both must
match the supplied payment hash. An invoice must use `Fibt`, with a nonzero amount.
Pending, received-but-not-paid, failed, mismatched, or unavailable records never become
successful evidence. The verifier trusts the configured operators' RPC responses;
it is not a separate cryptographic audit of their node databases.

Stored data is a whitelist: payment hash, statuses, checked time, raw asset amount/fee
units, and sender-reported network duration. Tokens, payment preimages, raw node bodies,
and endpoint credentials are not sent to the browser or stored as evidence. Asset units
are deliberately not converted to dollars or called a redeemable stablecoin.

No real supplier was contacted or paid. No bank or Fiber funds were sent. Mock node
responses exist in automated tests only and are never seeded into the application.
