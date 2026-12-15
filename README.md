# Akeenah Flow

A working MVP for procurement coordination, client receivables and supplier payment
operations. React + TypeScript, Express, and a persistent SQLite database. This
application records externally executed payments; it does not send fiat funds.
Fiber is isolated behind a disabled adapter because this repository has no verified
SDK, node, network or asset configuration.

## Run locally

Requires Node **22.13 or later** (tested with 22.23.5) and npm. Node's built-in
SQLite driver is experimental on Node 22 and may print a warning.

```sh
npm ci
npm run dev
```

Open **http://localhost:3000**. Create the first administrator account in the browser.
There is no default password. Optional fictional demo records can be loaded during
setup or under Workspace settings. Use the sidebar selector to switch between demo
and live records; their relationships and metrics stay separate.

The default database is `data/akeenah.sqlite`. It survives application and browser
restarts. Closing a browser does not clear records. Local storage holds only the
selected dataset; business records and sessions live on the server.

Optional configuration: copy `.env.example` to `.env`. Change `APP_ORIGIN` if you
change the host name or port used in the browser. No Fiber secrets are needed.

## Working workflow

1. Register a client and supplier. Record supplier currencies and accepted methods.
2. Create an order with both quotations, their original currencies and a payment
   deadline. The initial stages follow the supplied brief and can be edited in settings.
3. Create incoming or outgoing payment obligations against the order. Create separate
   obligations for instalments. References must be unique within the selected dataset.
4. Request approval. An administrator or approver approves the record. Finance staff
   record payment initiation **after** using the bank/provider, including its reference.
5. Record receipt separately, then the amount that became usable. Partial receipts
   leave an outstanding obligation even if the received portion is available.
6. Record bank, intermediary, other and FX costs; reconcile observed amounts. Every
   status or reconciliation change adds an audit entry with actor and dates.
7. Review dashboard deadlines and filter analytics by requested date, currency,
   counterparty country, order supplier/client, method and direction.

An outgoing payment's “Received” stage means supplier receipt confirmation. It does
not imply fiat conversion or independent usability. Employee observations are not
independent bank verification. “Available” means the employee recorded evidence of
usable funds; an initiated or processing transfer never implies settlement.

## Roles

- **Administrator:** all operations, workflow settings, employee creation, demo import.
- **Finance:** contacts, orders, draft payment records, operational updates and reconciliation.
- **Approver:** approve or return requests; read other records.

Administrators can record and approve the same payment. Mandatory two-person control
is not enforced. Passwords use salted scrypt hashes; sessions use hashed random tokens
in SQLite and HttpOnly, SameSite=Strict cookies. Sessions expire after 12 hours.
All mutations require the configured browser origin. Forms and the API validate input;
record versions prevent silent overwrites. Credential material is never returned to
the client. Account recovery, account disabling, password changes, SSO and MFA are
not part of this MVP.

## Checks

```sh
npm test
npm run build
npm run format:check
```

Tests cover auth/origin checks, role restrictions, lifecycle transitions, receipt
evidence, concurrency, duplicate references, persistent storage, dataset isolation,
FX arithmetic, partial receipts, fees and unavailable-provider behavior. Tests use
throwaway databases and local HTTP servers; no payment network is called.

See [verification notes](docs/verification.md) for the browser acceptance checks.

## Production build

```sh
npm run build
APP_ORIGIN=https://flow.example.com COOKIE_SECURE=true npm start
```

Run behind a TLS reverse proxy on the same origin. `npm start` deliberately refuses
insecure cookie/origin settings. Keep the Node server on a private interface and
finish first-account setup before giving others access. Install dependencies including
`tsx`; it runs the TypeScript server. The frontend is served from `dist` in production.
The MVP is designed for a single trusted organization and modest traffic, not a
multi-tenant financial service. SQLite calls are synchronous; use a proper migration
and concurrency strategy before scaling beyond this footprint.

## Back up records

Stop the server cleanly, then copy the entire `data` directory to your protected backup
location. Restore only while the server is stopped. If using an online SQLite backup
mechanism, include WAL handling; copying the main file during writes is not a reliable
backup. Backups contain business data, password hashes and session records. Restrict
filesystem access and test restoration. Use a dedicated persistent volume in deployment;
do not place the database on an ephemeral container filesystem.

## Scope and limitations

- Six fiat currencies: KES, USD, EUR, GBP, CNY (two decimals) and JPY (whole units).
  No cross-currency totals or invented exchange quotes.
- No bank API, wallet, FX service, credit facility, off-ramp, blockchain transaction
  or supplier notification is executed. Verification evidence is entered as text;
  attachments and independent bank statement import are not implemented.
- An obligation represents one tracked payment attempt, with one receipt and one
  availability observation. Amend observed amounts through reconciliation. For multiple
  instalments create separate obligations; the system does not auto-split allocations.
- An order's quote and recorded obligations are displayed separately. Quotation amounts
  do not automatically create payment obligations, and obligation totals are not capped
  at a quote. Confirm the allocation before creating another payment.
- Failed payments remain outstanding. Cancel a failed attempt only after deciding how
  its underlying obligation is handled; creating a replacement without cancelling the
  failed obligation will double count it. Cancellation is a record decision, never an
  external network cancellation. Fees already recorded remain in cost analytics.
- Draft terms are immutable after creation. Correct them by cancelling and replacing the
  draft; state events and reconciliation amendments are append-audited. Timestamp correction
  and general deletion are not exposed. History is application-controlled, not tamper-proof
  against administrators with direct database access.
- No claim of cost or time savings is made. Reported transfer delays, US$245 charges
  and KES 2 million annual losses are unverified and are not used as business metrics.
  IPO and L>C remain undefined.

See [architecture and calculations](docs/architecture.md),
[Fiber integration boundary](docs/fiber-integration.md), and
[initial repository inspection](docs/implementation-plan.md).
