# Akeenah Flow payment desk

## Product idea

Client → Akeenah → supplier. The interface explains the business relationship and
puts the next decision beside its record. Primary navigation is **Today, Orders,
People**. Reporting, reconciliation, settings and demonstrations are secondary tools.
Do not reintroduce a large module sidebar or a dashboard of decorative metrics.

## Working surfaces

- Today: server-prioritised work list on the left, selected payment on the right.
  Separate actionable work from waiting. Keep the list visible while completing an action.
- Orders: searchable case files with the three-party flow, each currency's obligation,
  in-place payment preparation, quotations and history.
- People: one directory for clients and suppliers, with balances and associated orders.
- Phones: list first, then selected detail, with a clear return action and bottom navigation.
- Search: an accessible workspace search, also available through Cmd/Ctrl+K.

## Visual identity

Restrained teal on white and slightly tinted neutral surfaces. The mark's three bars
refer to the parties in the procurement flow. Use the established OKLCH tokens in
src/styles.css, with the desk structure in src/desk.css.

Primary: oklch(0.43 0.075 200). Ink: oklch(0.25 0.015 200). Muted:
oklch(0.46 0.015 200). State colours have named meanings and text labels.
No invented savings, simulated provider confirmations, gradient decoration or card grids.

## Typography and spacing

One system sans family; tabular money. Desktop page title 32px, case title 25px,
working action 19px. Routine text 12–14px with clear contrast; form inputs reach 16px
on phones. Small labels support the action rather than competing with it.

The top bar replaces the old sidebar. Desktop uses a bounded two-pane workspace with
independent scrolling, preserving context. Panels use thin rules and 6–12px corners.
Mobile uses the full width and natural page scrolling.

## Interaction details

- One current action, supporting facts in deliberate tabs/disclosures.
- Financial confirmation stays explicit; suggested values are visible and editable.
- Unsaved fields survive switching records within the desk. Background reads pause
  while forms are dirty. Leaving a workspace with unfinished input asks before discarding it.
- Required-field errors appear beside the control. Saved results update stages and balances.
- Keyboard focus follows the selected record. Search supports Escape and Cmd/Ctrl+K.
- Reduced motion is respected. Short state transitions only; no decorative animation.

See docs/revamp/prompt.md for the implemented brief and docs/revamp/research.md for
source-grounded references. An attractive interface is not evidence of faster real-world
work; record observed task reductions and test results separately.
