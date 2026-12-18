# Supplier persistence investigation — 18 December 2026

## Result

The KES supplier-form inconsistency is fixed and verified in a real browser. Selecting
KES now saves KES as the preferred currency and includes it in supported currencies.
Creating a KES order for that supplier succeeds. Editing and reloading retain the
currency, contact name, email and phone.

**The exact reported silent changes were not reproduced:** the original implementation
rejected the inconsistent KES request instead of successfully saving USD. A correctly
formed supplier request preserved all three contact fields before the fix, including
through browser editing, reload and database restart. No evidence supports blaming the
database or response mapping for the reported contact loss. That report remains open
pending the audited supplier name/ID, app URL, or original request/response evidence.

The final verification passed **72 automated tests** and **8 browser workflow checks**.
TypeScript checking through the production build and the Vite build passed. All test
data was isolated. No payment was created or sent in the supplier browser workflow.

## Trace completed before application changes

Creation starts at `PeopleDesk` in `src/desk.tsx`: Add company → Add supplier navigates
to `#suppliers/new`. `App` in `src/main.tsx` renders `PartyForm`. Editing routes to the
same component at `#suppliers/:id/edit`, with the persisted party passed as `existing`.

Before the fix, currency and contact controls were uncontrolled DOM inputs initialized
with `defaultValue`; supported currencies were separate `defaultChecked` checkboxes.
`form()` in `src/ui.tsx` reads `new FormData(event.currentTarget)`. `PartyForm.onSubmit`
constructs the JSON payload. `api()` in `src/api.ts` serializes it without renaming fields.

| Data                 | Form control / original source                                                                      | JSON and validation field                                                | SQLite storage                                         | Read/display mapping                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------- |
| Preferred currency   | `select[name=currency]`; new supplier default USD, edit default existing currency with USD fallback | `currency`; required `CURRENCIES` enum                                   | `parties.currency`, text, NOT NULL, **no USD default** | `party()` spreads the stored scalar; `PeopleDesk` displays `p.currency` |
| Supported currencies | `currency_KES`, `currency_USD`, etc.; new supplier default USD checked                              | `currencies`; array, must include preferred currency                     | `parties.currencies`, JSON text                        | `party()` parses JSON; `saveOrder()` checks this list                   |
| Contact name         | `input[name=contactName]`; edit initialized from existing contact                                   | `contactName`; trimmed string, omitted creation value defaults to empty  | `parties.contactName`, text, NOT NULL                  | `p.contactName`, otherwise “Not recorded”                               |
| Email                | `input[name=email]`; edit initialized from existing email                                           | `email`; email or empty string, omitted creation value defaults to empty | `parties.email`, text, NOT NULL                        | `p.email`, displayed as a mail link                                     |
| Phone                | `input[name=phone]`; edit initialized from existing phone                                           | `phone`; trimmed string, omitted creation value defaults to empty        | `parties.phone`, text, NOT NULL                        | `p.phone`, otherwise “Not recorded”                                     |

`POST /api/parties` and `PUT /api/parties/:id` in `server/app.ts` call `saveParty()` through
the existing mutation wrapper. `partySchema` validates the payload. `saveParty()` spreads
the parsed fields into `insert()` or `update()`, including all contact fields. `insert()`
and `update()` serialize arrays as JSON but do not convert scalar currency/contact values.
The service returns `getRecord()`, which calls `party()`. `App.reload()` fetches `/api/desk`;
`snapshot()` uses the same party mapper before `PeopleDesk` renders the result.

Creation and editing use the same field names, serialization and service. Editing also
sends the stored version to prevent overwriting another employee's changes. No field-name
mismatch was found between these layers.

## Confirmed causes

### Currency controls could disagree

`PartyForm` in `src/forms.tsx` initialized preferred currency and supported currencies
independently. Changing the preferred dropdown to KES did not change the USD checkbox.
The real browser sent:

```json
{
  "currency": "KES",
  "currencies": ["USD"],
  "contactName": "KES Test Contact",
  "email": "kes-supplier@example.com",
  "phone": "+254700000111"
}
```

The API returned HTTP 400. `partySchema.superRefine()` correctly required the preference
to be supported, but its issue had an empty path. The response put the explanation under
`fields[""]`, which `useSave()` could not associate with a control. The user saw “Check the
highlighted information” without a highlighted field explaining the currency mismatch.

Selecting KES support explicitly made the original implementation save and return KES
with every contact field intact. A read-only SQL query and the browser detail view agreed.

### Incomplete legacy currency records were unsafe to load or edit

The old edit form fell back to USD when a stored preferred currency was absent. Separately,
`party()` parsed supported currencies without handling invalid JSON; a malformed historical
value could fail the entire workspace snapshot. Neither behavior should guess a payment
currency or silently rewrite an existing record.

### Contact-loss report remains unconfirmed

The original normal creation/edit workflow preserved `contactName`, `email`, and `phone`.
The browser and API tests confirmed this before application edits. The validator's empty
defaults apply when contact fields are omitted; the observed test requests included the
entered values and the service retained them. This is a coverage finding, not proof that
those defaults caused the supplied audit result. No speculative contact-field rewrite was
made, and this report does not claim the original contact-loss incident is resolved.

## Changes and responsible functions

- `src/forms.tsx`, `PartyForm`: preferred currency and supported currencies now use React
  state. The preference is always included. A new supplier's implicit USD default is not
  retained as extra accepted currency after choosing KES. Editing preserves previously
  recorded support. Missing legacy preferences require an explicit selection. Contact
  inputs and their submission mapping remain unchanged.
- `server/validation.ts`, `partySchema.superRefine`: attach the mismatch error to `currency`
  so the existing form error handler can show it next to the right field.
- `server/database.ts`, `party`: return `null` for an unrecognized/missing preferred currency;
  safely read supported-currency arrays, retaining recognized entries. Reads do not modify
  the database. No migration or automatic repair was added.
- `shared/domain.ts`, `Party`: accurately model an unknown legacy preference as nullable.
  No payment types, arithmetic or state transitions changed.
- `src/desk.tsx`, `PeopleDesk`: display “Currency needs review” for an unknown preference.
- `src/journeys.tsx`, `OrderEditor`: selecting an incomplete company leaves currency blank
  and requires a choice, instead of reusing an unrelated default. Payment components in
  this file were not changed by this task.
- `server/service.ts`, `saveOrder`: require review of an unknown supplier preference; name
  the requested and supported currencies when rejecting an unsupported quotation.
- `server/seed.ts`, `seedDemo`: type annotations distinguish valid fixture currencies from
  potentially incomplete legacy company records. Seed values and records are unchanged.
- `package.json`: add `test:browser:suppliers` as a separate real-browser regression command.

## Regression coverage and results

`tests/supplier-persistence.test.ts` adds seven tests with disposable SQLite databases:

- KES and USD supplier creation, raw database fields, API reload, unchanged edits,
  contact-only edits and database restart retain all expected fields.
- KES-supported suppliers accept KES orders; unsupported currencies fail with guidance.
- Preferred/supported mismatch errors identify the preferred-currency control.
- Empty, unknown and malformed legacy configurations remain readable, preserve contacts,
  block orders pending review, and accept an explicit valid repair. Reads leave raw data intact.

`tests/browser/supplier-persistence.mjs` starts an isolated app and a dedicated Chrome
session through agent-browser. Eight checks cover KES/USD suppliers, a KES client,
editing both supplier currencies, contact display/reload, KES order creation, unsupported
currency guidance, and explicit legacy correction. The runner disables Fiber, blocks
execution requests, verifies zero payment records, and cleans up its browser/server/database.

The new browser test failed before the fix with the captured `KES`/`["USD"]` payload and
HTTP 400. The valid-field API tests passed before the fix, confirming that normal backend
persistence already worked. After the fix all supplier tests, browser checks and the full
72-test suite passed. `npm run build` includes TypeScript checking and also passed.

```sh
npm test
npm run build
npm run test:browser:suppliers
```

The browser command requires agent-browser and Chrome. If the CLI is outside PATH, set
`AGENT_BROWSER_BIN=/path/to/agent-browser`. `npm test` alone does not run the browser suite.
Review logs are under the ignored `artifacts/supplier-persistence/` directory.

## Why earlier tests missed the issue

`tests/api.test.ts` builds supplier JSON directly with `currency: 'USD'` and
`currencies: ['USD', 'KES']`. It bypasses the browser controls and never creates the
inconsistent payload. Its fixture also omits contact fields and does not assert contact
retention through browser edits. The earlier journey tests primarily create contacts
inline while creating an order, which is a different UI path. The new browser test covers
People → supplier registration and detects the actual preferred/support control interaction.

## Smallest payment-copy recommendations — not implemented

The manual workflow already says transfers happen through a bank/provider and uses a
bank-reference field. The Fiber panel explicitly labels SUSD as a CKB testnet asset and
states it does not settle a USD bank obligation. Preserve those distinctions.

1. Make the manual action explicit, for example “Record KES bank transfer,” with “Make
   the transfer through your bank first. This action only records it.” Avoid approval
   copy implying approval itself moves money; say that approval sends no funds.
2. Keep “Send approved test payment” and the SUSD warning beside the executable action.
   The current uncommitted `PaymentActions` consent text hardcodes **2.00 SUSD**; it should
   display the actual approved amount. Its missing routing-fee fallback should say “Not
   reported,” rather than inventing zero. These are recommendations only; payment logic
   and the existing uncommitted payment UI were preserved.
3. Clarify the demo footer as “Demo records · no real-money transfers.” The current
   “Fictional data. No real payments.” can blur the distinction between fictional business
   records and actual transfers of valueless testnet tokens. Keep asset/network labels
   visible independently of the demo/live record selector.

## Limits and preservation

No real or testnet funds were sent, no live business records were changed, and no changes
were committed. The pre-existing patch remains intact. Hash comparisons confirm the Fiber
executor, RPC verification, SUSD amount helpers and mutation/idempotency implementation
are unchanged. Existing styles and pre-existing payment UI changes were retained.

Old records containing a valid but incorrect USD value or blank contacts cannot reveal
what was originally typed. Recover those values only from confirmed supplier information
or original audit/request evidence; do not infer or backfill them. The original contact-loss
report and the reported successful KES-to-USD overwrite still need that evidence.
