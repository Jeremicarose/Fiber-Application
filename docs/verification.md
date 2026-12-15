# MVP verification

Verified locally on 2026-12-15 with Node 22.23.5, SQLite 3.54.1 and Chromium through
agent-browser. Tests and browser checks used disposable databases. No bank or Fiber
network was called, and no funds were sent.

## Automated

- `npm test`: 17 tests passed, no failures or skipped tests.
- `npm run build`: TypeScript validation and Vite production build passed.
- Database persistence: tests closed and reopened a physical SQLite file and verified
  payment amounts, final status and audit history.
- Domain/API coverage: exact minor-unit arithmetic, FX rounding, separated currencies,
  distinct approval/initiation/receipt/availability, zero-receipt rejection, partial balances,
  deduction rules, mandatory external evidence, chronological events, roles, authenticated
  sessions, origin checks, duplicate references, stale writes, demo isolation, workflow
  configuration restrictions and unavailable payment adapters.

The sandbox initially prohibited temporary HTTP test sockets. The same suite passed with
local networking enabled. This was an execution-environment issue, not an app test failure.

## Browser acceptance

- First administrator setup and explicit demo import worked through real forms.
- Client registration and order creation with separate KES/USD quotation amounts
  saved through the mobile forms and displayed their linked records correctly.
- A draft incoming payment was created and moved through approval, initiation, receipt
  and availability. At initiation the obligation remained outstanding.
- For a fictional USD 100 payment, USD 80 received and USD 75 usable left USD 20
  outstanding. Reconciliation displayed the separate USD 20 receipt difference and
  USD 5 usability difference. A USD 2 bank fee amendment saved with an audit entry.
- A saved payment and login session survived a server restart and browser reload.
- Desktop dashboard received visual inspection. All nine main views rendered at
  390px width with no page-level horizontal overflow. Wide tables scroll internally.
- Automated axe-core WCAG A/AA scan: payment detail, zero violations; final mobile
  dashboard, zero violations. This is a scoped automated scan, not an accessibility
  certification or a full manual assistive-technology audit.
- Fixed issues found in browser review: hidden dataset label on mobile, an activity
  link distinguishable only by color, and hidden table headers escaping their scrolling
  container. Added a response-dataset guard to prevent late fetches displaying data under
  the wrong live/demo label.
- No uncaught browser JavaScript errors were reported during the exercised payment flow.

## Not verified

Actual bank reconciliation against external statements, real cost/time improvements,
independent supplier asset acceptance, Fiber execution, production deployment and load,
backup restoration in a production environment, and multi-user concurrent load. The API
stale-version behavior is tested, but large-scale simultaneous use is not benchmarked.
