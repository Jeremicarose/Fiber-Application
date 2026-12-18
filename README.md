# Akeenah Flow

Public user guide: **`/docs/`**. For the zero-budget judge deployment, see
[free demo deployment](docs/demo-deployment.md). The [submission draft](docs/submission.md)
keeps unverified claims and remaining fields explicit.

A working MVP for procurement coordination, client receivables and supplier payment
operations. React + TypeScript, Express, and a persistent SQLite database. This
application records externally executed payments; it does not send fiat funds.
Optional Fiber execution supports approved SUSD test-asset payments between two configured
CKB testnet nodes. A real 2.00 SUSD transfer has been independently rechecked on both nodes;
see the [P0 verification record](docs/fiber-p0-verification.md). This proves the controlled
testnet route, not USD settlement, a production supplier route, or fiat conversion.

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

**Email wallet connection:** open **Wallet**, or use the wallet link on the sign-in
screen. Set `KEYWAY_APP_ID` to your registered public Keyway app ID to enable email-code
wallet creation/recovery. See [Keyway setup and boundaries](docs/keyway-wallet.md).
Wallet sign-in is separate from employee access and uses CKB testnet only.

## Working workflow

For the focused hackathon example, select **Demo records → Supplier route demo →
Load fictional example**. It compares one USD 9,800 obligation using explicitly
estimated acquisition, funding, transfer, conversion and withdrawal costs. Missing
costs remain unknown. No sample figures are treated as measured savings.
See the [demo guide](docs/supplier-demo-guide.md), [six-area audit](docs/supplier-demo-audit.md),
and [verification record](docs/supplier-demo-verification.md).

1. Choose **Create order**. Select existing companies or add the client and supplier on
   the same form. Currency preferences are reused. Leave unknown quotations blank.
2. On the order, see both outstanding balances and choose **Prepare client payment**
   or **Prepare supplier payment**. Review the suggested reference, currency, date and
   unallocated quotation amount. Confirm that the amount is actually agreed and owed.
3. **Prepare and request approval** saves the payment and requests approval together.
   The approver opens it from their home work list and reviews the payee and amount.
4. Finance opens **Record bank payment** after making the transfer externally. Review
   the suggested amount, enter the bank reference, and confirm the observation.
5. **Confirm amount received** asks for the observed amount and reuses the reference.
   Partial receipt leaves the remainder owed. **Confirm funds usable** remains separate.
6. For a difference or missing receipt, open the same payment. Record costs, fee terms
   and evidence under **Check amounts**. Blank fees mean unknown; only enter zero if
   checked. Cross-currency rates must be explicitly supplied.
7. If the external result is uncertain, record that it needs checking. A replacement
   can be prepared only after verified failure without payment. It needs a fresh approval;
   original fees/history remain and the obligation is not counted twice.

The home page shows role-appropriate approvals, deadlines, missing receipt confirmations,
uncertain or failed transfers, and amount differences. The order and payment pages keep
related actions together. See [journey changes and verification](docs/workflow-improvements.md).

For manual payments, “Received” means employee-recorded supplier receipt. For Fiber,
it means both nodes confirmed the same validated SUSD testnet payment. Neither implies
fiat conversion, completed business reconciliation, or independent usability. Employee observations are not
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

For supplier creation/editing and KES order regression in a real browser, run
`npm run test:browser:suppliers` with agent-browser and Chrome installed. The runner
uses a disposable database, disables Fiber and creates no payments. See the
[supplier persistence investigation](docs/supplier-persistence-investigation.md).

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
  SUSD is a separate test asset: two-decimal business amounts scale to eight-decimal
  network units. No cross-currency totals or invented exchange quotes.
- No bank API, fiat wallet funding, FX service, credit facility, off-ramp,
  mainnet transfer, or supplier notification is executed. Manual verification evidence is entered as text;
  attachments and independent bank statement import are not implemented.
- An obligation represents one tracked payment attempt, with one receipt and one
  availability observation. Amend observed amounts through reconciliation. For multiple
  instalments create separate obligations; the system does not auto-split allocations.
- An order's quote and recorded obligations are displayed separately. Quotation amounts
  do not automatically create payment obligations, and obligation totals are not capped
  at a quote. Confirm the allocation before creating another payment.
- Failed payments remain outstanding. The guided check/replacement flow requires an
  employee to confirm failure without payment, then transfers the obligation to a new
  attempt awaiting fresh approval atomically. This replacement action sends no funds.
  Uncertain results block replacement; Fiber attempts must be checked by their recorded payment hash.
- Draft terms are immutable after creation. Correct them by cancelling and replacing the
  draft; state events and reconciliation amendments are append-audited. Timestamp correction
  and general deletion are not exposed. History is application-controlled, not tamper-proof
  against administrators with direct database access.
- No claim of cost or time savings is made. Reported transfer delays, US$245 charges
  and KES 2 million annual losses are unverified and are not used as business metrics.
  IPO and L>C remain undefined.

See [architecture and calculations](docs/architecture.md),
[Fiber integration boundary](docs/fiber-integration.md), and
[initial repository inspection](docs/implementation-plan.md), and
[fee-responsibility rules and upgrade behavior](docs/fee-responsibility.md).
