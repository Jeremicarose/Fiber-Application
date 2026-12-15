# Repository inspection and implementation plan

Inspected 2026-12-15 before implementation. The repository contained only a
README with the text “First Application”. There were no source files, dependency
manifests, environment files, UI components, database, Fiber SDK, documentation,
or tests to reuse or run. Git had no local changes. Node 22.23.5 is available;
its built-in SQLite driver was exercised successfully.

## Implementation

1. React + TypeScript through Vite, Express API, persistent SQLite database.
   Keep the domain model shared; put authoritative validation on the server.
2. Explicit clients, suppliers, configurable order stages, payments, dated
   lifecycle events, fee categories, reconciliation observations and audit events.
   Store money as integer minor units; never sum unlike currencies.
3. Local owner setup and employee accounts, server-side sessions, role checks,
   same-origin mutations, validation and optimistic concurrency protection.
4. Separate demo and live data in all views and relationships. No fabricated
   outcomes or hardcoded dashboard numbers. Demo import is explicit.
5. Manual provider records external activity only. Fiber adapter fails closed
   until verified capabilities exist. No network execution in this MVP.
6. Workflow/API tests, production compilation, browser workflow and responsive
   checks. Document setup, calculations, backup, limitations and Fiber gates.

## Business uncertainties

IPO and L>C remain undefined. Workflow stages are editable. Reported transfer
times, US$245 fees and KES 2 million annual losses are not verified metrics and
are not used as dashboard data or evidence of product savings.
