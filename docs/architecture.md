# Architecture and calculations

## Structure

- `shared/domain.ts`: record types, currency precision, state transitions, arithmetic,
  reconciliation and aggregation. The browser calculates views from authenticated,
  dataset-scoped database snapshots. There are no hardcoded dashboard totals.
- `server/database.ts`: schema versions 1, 2 and 3, foreign keys, indexes, transactions, explicit
  SQL reads and writes. SQLite in WAL mode persists records locally.
- `server/service.ts`: authoritative business rules; all related changes and audit events
  commit in one transaction. Version checks reject stale writes.
- `server/auth.ts` and `server/app.ts`: password/session management, roles, same-origin
  mutations, validation, API errors, limited login attempts and response headers.
- `server/providers/`: provider boundary. Manual records observations; optional Fiber
  execution validates and sends approved SUSD test-asset payments on CKB testnet.
- `server/seed.ts`: explicit, idempotent fictional data import; all data has `dataset=demo`.
- `src/`: accessible native forms, tables, responsive workspace, reports and audit timelines.

```mermaid
flowchart LR
  UI[React workspace] --> API[Authenticated Express API]
  API --> Rules[Validation and workflow rules]
  Rules --> DB[(SQLite records and audit history)]
  API --> Manual[Manual provider: record externally executed payments]
  API --> Fiber[Fiber provider: controlled SUSD testnet execution]
```

## Data model

Clients and suppliers are typed `parties`. Each order references one of each. Orders
hold separate client and supplier quote currencies and amounts. Each payment references
its order and the corresponding counterparty, with a direction, expected amount, status,
receipt currency, effective FX rate, observed amounts, fees, due date and lifecycle dates.
Cross-dataset relationships, mismatched parties and mismatched quote currencies are rejected.
Every entity has an ID, version and creation date. Payment changes have update dates.
Supplier verification stores the employee ID, recording time and written evidence.
Audit events store event time separately from the time the employee recorded the event.

No pre-existing migrations were available. Schema version 1 creates tables idempotently.
Migration 2 adds explicit fee responsibility and agreement evidence, defaulting existing
records to unconfirmed. Migrations run atomically
and record their version; editing CREATE TABLE alone does not migrate existing databases.
Migration 3 adds known-fee markers, known-quotation markers, employee confirmation
time, uncertainty/failure-review fields, replacement links and durable mutation receipts.
Legacy nonzero costs remain observed; legacy zeros become unknown because the old
application did not establish whether zero was entered or defaulted. Existing observations
and obligations remain intact; historical obligations have no fabricated acceptance date.
Global stages are held in settings; stages in use cannot
be removed or renamed until the orders using them are moved.

## Amounts and FX

Money is stored as integer minor units, with at most 10^12 minor units per recorded
amount. Input never uses floating-point conversion to minor units. Currency-aware FX
conversion uses a decimal-string rate, BigInt rational arithmetic and nearest-minor-unit
rounding. UI formatting and descriptive averages may use JavaScript numbers.

- All fee fields are denominated in the payment's source/obligation currency.
- Initiated amount is in source currency; received and usable amounts use receipt currency.
- Rate means **receipt currency units per one source currency unit**. Same-currency rate is 1.
- Transaction charges = bank fees + intermediary fees + other fees.
- Total recorded cost = transaction charges + separately recorded FX cost.
- Deducted charges are a subset of transaction charges taken from the principal. They
  cannot exceed transaction charges or the initiated amount (expected amount before initiation).
- Expected receipt = `(initiated − deducted charges) × effective FX rate`, rounded to the
  receipt currency. FX costs are not subtracted again: the effective rate already reflects FX.
- Three discrepancy checks compare initiated versus expected, received versus expected
  receipt, and usable versus received. Unknown values remain unknown, not zero or matched.
- Confirmed receipt is converted back to source currency using the recorded rate and
  rounded. Outstanding = `max(0, expected − converted receipt − agreed recipient fee share)`.
  Sender-borne or unconfirmed fees receive no credit. Recipient-borne fees receive the full
  deducted amount; shared fees receive only the explicit recipient allocation. Confirmed
  agreements require evidence. Transfer arithmetic can match while an obligation remains
  unpaid; reconciliation therefore checks both. Before receipt, the full expected amount
  remains outstanding. See [fee responsibility](fee-responsibility.md). Cancelled obligations are
  excluded. These are operational obligations, not a formal double-entry accounting ledger.

## Metrics

Every metric is derived from the selected dataset's payment records. The home work list covers all currencies and displays each item in its own currency.
Its optional balances summary uses one selected source currency.
All-currency analytics show separate rows; no totals add KES to USD or EUR.

- Approval delay: approved − requested.
- Initiation delay: initiated − approved.
- Settlement duration: received − initiated.
- Time to usable funds: usable − initiated.
- Averages include only complete, non-cancelled timestamp pairs and show sample counts.
- Recorded fee totals include fees on failed or cancelled attempts because those costs may
  still have been incurred. Average cost uses records only when **all four cost categories were reported**. Unknown categories
  remain unknown, not confirmed zero. Totals sum reported values and show incomplete-record
  counts; categories without any observations show “Not recorded”. A zero is displayed
  only when explicitly reported. Deducted-principal fees have their own observation marker.
  Expected transfer receipt stays unknown until the deducted amount is reported.
- Overdue/delayed means due date is before today (UTC) and outstanding amount is positive.
  There is no unverified 48-hour bank-performance threshold.
- Completed count means `available`, pending excludes available/failed/cancelled. An available
  partial receipt may still have an outstanding balance and therefore be overdue.
- Orders awaiting payment counts distinct orders with a positive recorded obligation.
  Orders with quotations but no payment records do not yet have a recorded obligation.
- Date filters apply inclusively to requested dates; country means payment counterparty
  country. Client and supplier filters refer to the linked order, in either direction.

The event timestamps are employee observations; API validation prevents dates in the
future (with one minute of clock tolerance) and time moving backwards. The UI accepts event input in browser-local time and
converts it to ISO UTC; displayed history is UTC. There are no automatic settlement claims.

## HTTP surface

`/api/auth/setup`, `/login`, `/me`, `/logout`; `/api/snapshot?dataset=live|demo`;
`POST/PUT /api/parties[/id]`; `POST/PUT /api/orders[/id]`; `POST /api/payments`;
`POST /api/payments/:id/transition`; `PUT /api/payments/:id/reconciliation`;
`GET /api/providers`; `POST /api/providers/:provider/execute` (directs to the payment action);
`POST /api/payments/:id/fiber/execute`; `POST /api/payments/:id/fiber/refresh`;
`GET/POST /api/users`; `PUT /api/settings/stages`; `POST /api/demo`.

Health, setup/login and `/api/wallet/config` are public. Wallet configuration exposes
only the public Keyway app ID, provider and testnet network. Wallet email sign-in does
not grant an employee session or access to business records. API errors do not expose raw database
messages. Malformed requests are rejected, and no client-provided status can bypass the
payment lifecycle. Same-origin browser cookies are required for authenticated operations.

## Workflow shortcuts and safe submissions

An order may include new client/supplier details. Their creation, the order and audit entries
commit in one transaction; validation failure leaves no orphan contacts. Quotes may be
unknown; no quotation automatically creates an obligation. Preparation reads the existing
order and active allocations and suggests the unallocated quote. New payment creation
requires `confirmObligation=true`, and can submit directly for approval. Identical amounts
and due dates on the same order/direction require an explicit additional-obligation check.

`server/requests.ts` records successful mutation results atomically with the domain writes.
An optional Idempotency-Key is scoped to the authenticated actor and rejects different
payloads under the same key. Without a key, canonical method/path/body fingerprints replay
identical submissions. Versions still reject changed stale edits; timestamps for “now” are
assigned inside the backend action. No automatic network retry is performed. A connection
failure tells the employee that the result is uncertain. Identical resubmission returns the
saved result, including after a restart. Request records currently have no retention cleanup.

An uncertain external payment has a separate flag and employee report. It cannot be
advanced or replaced until checked. Only finance/admin may record checks or prepare a
replacement. Verified failure without receipt allows a transactional replacement: old
obligation cancelled, original costs preserved, new obligation awaiting fresh approval.
Provider credentials, network execution and automatic bank confirmation are not involved.

The preceding employee-report workflow describes manual payment records. Fiber has a
separate persisted attempt: its hash and node identities are saved before sending,
and both nodes must confirm a fully validated payment before receipt is populated.
`received` means verified SUSD network receipt in that path; it does not imply usable
funds, completed fee reconciliation or USD settlement. See the
[current integration boundary](fiber-integration.md) and [P0 evidence](fiber-p0-verification.md).

All task priorities, next-action labels, balances and discrepancies use shared domain rules.
The server revalidates financial inputs, actor permissions, dataset links and current versions.
Structured errors map to fields; native invalid fields expand hidden details. Conflicting
edits can compare the latest saved record without discarding the typed form.
