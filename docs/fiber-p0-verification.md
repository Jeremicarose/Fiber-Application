# Fiber P0 verification — 2026-12-18

## Result and scope

The controlled SUSD testnet payment is independently verified, and the false-success
logic is fixed. This is a local two-node proof on CKB testnet. It does not establish
supplier acceptance, a public hub route, USD funding, fiat settlement, withdrawal,
cost savings, or production readiness.

The existing QA transfer was checked again; no additional transfer was sent during
this P0 follow-up. The original nodes and QA database were not modified.

## Existing real payment, independently rechecked

Read-only node and database checks completed at **2026-12-18T02:40:27.556Z**:

| Field                               | Verified value                                                        |
| ----------------------------------- | --------------------------------------------------------------------- |
| Payment reference                   | `PAY-SUSD-DEMO-001`                                                   |
| Application payment ID              | `4370d046-477c-4571-84f0-58669b22c9e2`                                |
| Payment hash                        | `0x4bfe1364035dae443dcb32e5ecc58c36c249cb0b46c13d54e4fdcbcc447decc9`  |
| Network / node release              | CKB testnet / v0.10.1 on both nodes                                   |
| Genesis hash                        | `0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606`  |
| Sender node                         | `02649708530340c7945053072f93a1c6ff33137bdbe9d7ec66c3b46d54a2acff26`  |
| Recipient node                      | `02975d539a209e62a4964707d930d072233cd512480d1a261dacb3f6952ffbcb7b`  |
| Amount                              | 2.00 SUSD = 200 business minor units = 200000000 asset base units     |
| Sender / recipient statuses         | `Success` / `Paid` for the same hash                                  |
| Reported routing fee                | 0 asset base units; not a claim of zero total payment cost            |
| Sender-created / last-updated times | `2026-12-18T02:22:41.289Z` / `2026-12-18T02:22:41.424Z`               |
| Saved business state                | `received`, `fiberExecutionState=succeeded`, `outcomeUncertain=false` |
| Saved usable amount                 | Unset                                                                 |

The exact eight-decimal SUSD asset was checked, not just its ticker:

```json
{
  "code_hash": "0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb",
  "hash_type": "type",
  "args": "0x6ff0537e5c2510e58ecf8c82766d42e8ff281c993a90189b85178ba6ee19cdc000000000"
}
```

Verification used `node_info` on `127.0.0.1:18247` and `127.0.0.1:18257`, then
`get_payment` at the sender and `get_invoice` at the recipient. Both nodes were checked
against their expected identities, release and genesis hash. The recipient invoice
was checked against the expected hash, amount, SUSD script and payee. Expiry was
allowed for this historical recheck; it never excuses an identity mismatch.

The record was read from the supplied isolated `opencode/af-qa/qa-final.sqlite`
database. This is not the default application's `data/akeenah.sqlite`.

At **2026-12-18T02:46:01.106Z**, the patched `refreshFiberPaymentStatus` also confirmed
this payment using a consistent SQLite backup in a disposable directory. Assertions
verified `received`, 200 received minor units, zero routing fee, cleared uncertainty
and failure flags, unchanged original receipt time, and no usable amount. The original
QA database was opened read-only. The disposable copy was removed after the check.

## False-success fix

Previously, execution copied the sender/recipient success flags before validating the
invoice. When validation threw, the exception was recorded, but those flags could still
select success and populate receipt. The sender response's payment hash was also not
compared with the saved attempt.

Execution and refresh now share one evidence validator. It returns statuses only after
both responses match the intended payment. The outcome classifier only accepts matching
success or a confirmed failed sender with an unpaid invoice. Invalid or contradictory
evidence cannot produce success or verified failure. Refresh also checks the originally
saved node identities and amount. Database version checks reject stale verification writes.

`received` retains the QA definition: confirmed network receipt. It does not set usable
funds or complete fee reconciliation. Rechecking a payment already marked `available`
preserves that separate business observation.

## Automated coverage and verification commands

Final checks: **65/65 tests passed**, including **21 Fiber execution tests**.
TypeScript checking and the production build passed.

The initial focused run reproduced the false-success problem as a missing expected
rejection. After the fix, the Fiber execution tests cover invalid amount/hash/asset/payee/
network evidence, missing expiry, pre-submit rejection, conflicting terminal statuses,
lost responses and recovery, node-identity changes, concurrent submission, historical
paid invoices and separation of network receipt from usability. RPC fixtures are local
test data and never contact a payment network.

```sh
node --import tsx --test tests/fiber-execution.test.ts
npm test
npm run typecheck
npm run build
```

## Browser evidence and remaining limits

The supplied QA report records a desktop browser flow through approval, execution,
uncertainty and recheck. It also records the stale-conflict UI fix. This P0 follow-up
independently checked network/database evidence and the patched backend refresh; it
did not repeat that browser run or initiate another transfer.

Mobile QA, a fresh browser click-through after the last backend changes, and an in-browser
usability/reconciliation confirmation remain outstanding. Public hub routing, per-supplier
wallets, Keyway token support, fiat funding and withdrawals remain outside this proof.

No credentials, private keys, session tokens or payment preimages are included here.
