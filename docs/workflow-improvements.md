# Everyday workflow improvements

## Inspection and implementation plan

The baseline is React/TypeScript, Express and SQLite, with 23 passing tests. Existing
payment stages, currency arithmetic, fee agreements, roles, audits, dataset isolation
and stale-write protection are retained. Research files and business records are not
used as invented payment measurements.

Observed friction before this change:

- A new order requires separately registering both contacts, navigating back, then
  selecting them again. Quote fields default to zero even when unknown.
- A payment form repeats its order, counterparty context, dates, currency and amount.
  A draft then requires another submission just to request approval.
- All roles see the same dashboard. The next payment action appears after summary,
  timeline and reconciliation panels. Routine actions show an event-time field and notes.
- Fees default to zero; a missing cost looks like a known zero. Cost averages include
  those unknowns. Cross-currency rates default to 1.
- Failed attempts have no guided review/replacement; there is no durable request replay.
- Validation errors appear at the top, and a stale editor has no useful comparison.

Implementation: keep the architecture; add atomic contact-plus-order creation, suggested
references, order-context payment preparation with explicit obligation confirmation,
role-aware action lists, progressive forms, structured field errors, durable replay of
record mutations, explicit unknown costs and a review-before-replacement failure flow.

Human confirmation remains necessary for debt/quotation acceptance, approval, actual
initiation, observed receipt and availability, fee agreements, FX rates and external
failure resolution. No transfer execution or automatic external retry is introduced.

## Delivered journeys and measured effort

| Journey                               | Before                                                                           | Now                                                                                                                     | Required human decision                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Order with two new companies          | Three forms and three saves, followed by reselecting contacts                    | One order form and one atomic save; companies are added inline                                                          | Company details, supported supplier method and any quoted amounts                       |
| Prepare an order payment for approval | Open another payment page, supply a reference, save draft, then request approval | Open inline preparation on the order; suggested reference and unallocated quotation; one prepare-and-request submission | Check the actual obligation and due date; explicitly acknowledge any possible duplicate |
| Approve                               | Find a payment among module lists and locate the action below its detail panels  | Role-specific home item opens a review with payee and amount; one approval action                                       | Approval itself; an administrator is still permitted to approve their own record        |
| Record an external bank transfer      | Operational fields mixed with timestamps and supporting details                  | Next action first; amount suggested from the agreed obligation; reference plus explicit confirmation                    | Actual transfer and amount; historical event date if needed                             |
| Confirm receipt                       | Status selector and event fields shown alongside receipt entry                   | Next action asks for the observed amount; stored reference reused, time defaults visibly to now                         | Actual amount received; usability remains a separate confirmation                       |
| Investigate differences               | Navigate to reconciliation and inspect several figures                           | Work-list item opens the payment’s reconciliation form; remaining obligation shown first                                | Costs, FX rate and fee agreement evidence                                               |
| Recover a failed attempt              | Cancel/recreate manually, risking two outstanding obligations                    | Check result, then prepare replacement atomically for a fresh approval                                                  | Original failed without paying; uncertain results block further actions                 |

The old receipt form already prefilled an existing transaction reference. That behavior
is retained and made visible as context, rather than claimed as newly automated typing.
There is no measured employee completion-time claim. Counts above compare the actual
forms and save operations in the code and exercised browser journeys.

## Automatic work

- Shared domain rules calculate balances, fee responsibility, differences, stage durations,
  unallocated quotations and role-specific work lists. Different currencies stay separate.
- Order and payment reference suggestions are generated by the server and remain editable.
- Required fields, currency precision, supplier arrangements, permissions, acceptance checks,
  fee rules, dataset links and current record versions are validated on the server.
- Successful record mutations are stored with durable request fingerprints. Identical
  resubmissions return the same result and do not duplicate the record or audit event.
- Financial changes and their audit entries commit together. Failed composite orders leave
  no partial contacts. Related views refresh after success.
- Blank costs remain unknown. Explicit zero is a report, not a default. Cost averages use
  only records with all cost categories reported. Historical zeros are conservatively unknown.
- A stale edit shows a conflict and retains the form. The employee can compare the latest
  record before explicitly proceeding with their retained entries.

## Verification, 2026-12-16

- Current repository suite: **38 tests passed**, none skipped or failed. This includes
  the pre-existing supplier route demonstration tests, which were preserved.
- Production build and strict TypeScript check passed.
- The regression suite covers all eleven requested scenarios where server automation can
  verify them: inline creation, roles, initiation versus settlement, partial receipt, fee
  shortfalls, failure/uncertainty recovery, repeated/concurrent submits, stale edits,
  database/replay persistence and dataset isolation. Browser checks cover the UI portion.
- Real browser: new order with new client and supplier, using Tab navigation and Enter;
  finance preparation; approval under a separate account; initiation; partial receipt;
  fee reconciliation; inline validation retaining entered values; and conflict comparison
  retaining the unsaved description before a successful resubmission.
- The USD 1,000 example stayed USD 1,000 owed after initiation, then USD 245 after a
  USD 755 receipt. Recording USD 245 sender-borne fees did not remove the shortfall.
  Unentered intermediary fees remained blank/unknown.
- Browser records survived a restart from the development server to the compiled app.
  Automated tests also reopen a real database file and replay a saved request.
- At 390px, all nine main views plus order creation and the payment form had no page-level
  horizontal overflow. Wide data tables remain independently scrollable.
- Final scoped axe-core WCAG A/AA scans of the payment form and work-list page had zero
  violations and zero incomplete checks. A checkbox width regression found in mobile
  testing was fixed and rechecked. The work-list scan was repeated after a transient toast.
- Switching to demo removed the live test payment and displayed the fictional-data banner.
- Browser tooling sometimes lost its active tab, and development reloads invalidated
  references. Those interrupted attempts were not counted as passes. Final checks used
  the compiled app and browser batches; the completed results above are from those runs.
- No funds were sent, and no payment network or real bank account was called in these tests.

## Limits

These are deterministic checks and a developer-run browser walkthrough, not a field study
with new Akeenah employees. Physical phones, screen-reader sessions, production load and
real bank statement reconciliation have not been evaluated. The app still depends on
employee reports and evidence; no new payment execution or automatic bank confirmation
was added. One tracked obligation still has one receipt observation; use separate records
for instalments. Order creation still needs a known client and supplier, but both can now
be registered inline. Unknown quotations and dates may be left blank. Draft edits still
use cancellation/replacement, while reconciliation corrections are audited.

The optional supplier-route demonstration remains separate from operational obligations.
No interface change establishes payment savings, foreign exchange, withdrawal capability
or working capital. Fiber execution is not offered by the manual payment workflow.

The normal local server was restarted with the completed backend. Existing user, contact,
order, payment and audit-event counts were unchanged, and schema version 3 was confirmed.
The separate browser-test database and test server were removed after verification.
