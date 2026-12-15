# Architecture and calculations

## Structure

- `shared/domain.ts`: record types, currency precision, state transitions, arithmetic,
  reconciliation and aggregation. The browser calculates views from authenticated,
  dataset-scoped database snapshots. There are no hardcoded dashboard totals.
- `server/database.ts`: schema version 1, foreign keys, indexes, transactions, explicit
  SQL reads and writes. SQLite in WAL mode persists records locally.
- `server/service.ts`: authoritative business rules; all related changes and audit events
  commit in one transaction. Version checks reject stale writes.
- `server/auth.ts` and `server/app.ts`: password/session management, roles, same-origin
  mutations, validation, API errors, limited login attempts and response headers.
- `server/providers/`: provider boundary. Manual records observations; Fiber fails closed.
- `server/seed.ts`: explicit, idempotent fictional data import; all data has `dataset=demo`.
- `src/`: accessible native forms, tables, responsive workspace, reports and audit timelines.

```mermaid
flowchart LR
  UI[React workspace] --> API[Authenticated Express API]
  API --> Rules[Validation and workflow rules]
  Rules --> DB[(SQLite records and audit history)]
  API --> Manual[Manual provider: record externally executed payments]
  API --> Fiber[Fiber provider: unavailable until verified]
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
Future schema changes need explicit ordered migrations; editing CREATE TABLE alone will
not migrate an existing database. Global stages are held in settings; stages in use cannot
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
  rounded. Outstanding = `max(0, expected − converted receipt − deducted charges)`.
  Before receipt, the full expected amount remains outstanding. Cancelled obligations are
  excluded. These are operational obligations, not a formal double-entry accounting ledger.

## Metrics

Every metric is derived from the selected dataset's payment records. Dashboard figures use
one selected source currency. The status distribution and counts use that same selection.
All-currency analytics show separate rows; no totals add KES to USD or EUR.

- Approval delay: approved − requested.
- Initiation delay: initiated − approved.
- Settlement duration: received − initiated.
- Time to usable funds: usable − initiated.
- Averages include only complete, non-cancelled timestamp pairs and show sample counts.
- Recorded fee totals include fees on failed or cancelled attempts because those costs may
  still have been incurred. Average cost divides all recorded fees + FX costs by the matching
  record count. Missing fees count as zero; this limitation is displayed.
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
`GET /api/providers`; `POST /api/providers/:provider/execute` (always unavailable);
`GET/POST /api/users`; `PUT /api/settings/stages`; `POST /api/demo`.

Only health and setup/login endpoints are public. API errors do not expose raw database
messages. Malformed requests are rejected, and no client-provided status can bypass the
payment lifecycle. Same-origin browser cookies are required for authenticated operations.
