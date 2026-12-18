# Deducted fees and payment obligations

A bank deduction is an observation about a transfer. It does not establish that the
recipient agreed to accept less than the amount owed.

The payment's expected amount is the obligation **before any agreed recipient share**
of deducted fees. Record that agreement under “Record costs & reconcile amounts”.
For outgoing payments Akeenah is the sender and the supplier is the recipient; for
incoming payments the client is the sender and Akeenah is the recipient.

| Recorded agreement | Credited against the obligation                                     |
| ------------------ | ------------------------------------------------------------------- |
| Unconfirmed        | None; the shortfall stays outstanding and deducted fees need review |
| Sender pays        | None; the recipient is still owed the full expected amount          |
| Recipient pays     | All recorded deducted fees, with agreement evidence                 |
| Shared             | Only the recorded recipient share, with agreement evidence          |

For USD 1,000 owed, USD 245 deducted, and USD 755 received:

- Sender pays or unconfirmed: **USD 245 outstanding**.
- Recipient accepts all deducted fees: **USD 0 outstanding**.
- Recipient accepts USD 100 of the fees: **USD 145 outstanding**.

If the sender instead sends USD 1,245, USD 245 is deducted and USD 1,000 arrives,
the full USD 1,000 obligation is satisfied. The initiation difference remains visible
as an observed variation, with the fee record explaining it.

## Two reconciliation questions

1. **Transfer arithmetic:** did `(initiated − deducted fees) × effective FX rate`
   match the amount received? This can match even when the recipient is underpaid.
2. **Business obligation:** how much remains after confirmed receipt and the recipient's
   agreed fee share? This balance drives receivables, supplier obligations and overdue flags.

All deducted fees and the agreed recipient share are in the obligation currency.
Receipt is converted back to that currency using the recorded effective FX rate.
Rounding and separate fee categories retain the rules in `architecture.md`.
A recipient share must be strictly between zero and the deducted amount for “Shared”;
choose sender/recipient for a full allocation. With no deductions yet, a shared amount
of zero is permitted until charges are known. No credit is granted before confirmed receipt.

## Existing records

Database migration 2 adds fee responsibility, the recipient share and agreement evidence.
Existing records default to **unconfirmed**, including previously available payments.
Their amounts, timestamps, fee observations and audit history are preserved. Their record
versions advance once so stale edits cannot reuse the earlier financial assumptions.
Outstanding balances may increase after upgrade: this exposes previously hidden shortfalls,
not a new bank charge. Deductions with unconfirmed terms are highlighted in payment details,
the dashboard attention list and reconciliation. Cancelled obligations stay excluded.

Confirm terms against an order, contract or documented recipient agreement. Enter the
source and date. Changes require the ordinary finance/admin permission and append an audit
event containing the old and new values. The application records an agreement; it does not
independently verify a contract or authorize a new commercial concession.

## Remaining limitations

Staff still enter observations and evidence manually. Unentered fee fields are unknown.
Cost totals are partial when records are incomplete; cost averages include only records
with all cost categories reported. A matching amount does not certify every cost is known.
Fee responsibility changes obligation balances, not the recorded bank-charge totals.
This is an operational ledger, not a contractual or accounting determination.
Fiber execution remains unavailable. No savings or transfer-speed improvement is demonstrated.
