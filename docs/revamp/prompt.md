# Akeenah Flow: payment-desk revamp brief

Act as a product designer and full-stack engineer. Revamp the working Akeenah Flow
application so a busy procurement employee can see the next decision and finish it
without navigating a collection of administrative modules.

## Product idea

A payment desk organised around **client → Akeenah → supplier**. The product's
identity comes from making this real business relationship legible, not from adding
visual decoration. Study documented design-award winners, identify specific useful
patterns, cite the sources, and translate those patterns to this business.

## Build requirements

1. Replace the existing ten-destination sidebar with three primary destinations:
   **Today, Orders, People**. Keep reports, reconciliation, settings and the isolated
   supplier-route demo accessible as secondary tools. Preserve old deep links.
2. Today is a working desk: a prioritised list alongside the selected payment's next
   action. Complete an approval, record a bank transfer, or confirm a receipt without
   leaving the list. Preserve position and typed work when switching records.
3. Orders are case files. Keep client, supplier, both currency-specific obligations,
   payments, quotations and history together. Show the relationship and progress in
   an immediately understandable visual. Prepare payments inside the case file.
4. Put the next decision first. Show only necessary fields. Separate supporting
   facts/history from the working form. Keep optional details closed until needed.
5. Move repetitive work behind the interface: server-derived task priorities and
   summaries, reference suggestions, allocations, calculations, validation, safe
   replay of submissions, audit history and quiet background refresh. Background
   refresh must never discard an unsaved form or expose the other dataset.
6. Show clear outcomes after save, specific empty states and field errors. Keep
   keyboard focus visible and logical. On phones, use a list-to-detail flow with
   a clear return action rather than squeezing two desktop columns together.
7. Keep the established teal identity but rebuild the shell, layout, typography,
   spacing and interactions. The difference must be obvious on first opening.
8. Reuse React, Express, SQLite and the existing financial/service rules. Preserve
   records, employee permissions, concurrency checks and demo/live separation.

## Non-negotiable financial truth

A quotation is not a confirmed debt. Sent is not received. Received is not usable.
Unknown fees are not zero. Bank deductions do not settle a supplier shortfall unless
that supplier agreed to bear them. Employee reports are not automatic bank evidence.
Uncertain results need checking before another attempt. No payment execution, FX,
withdrawals, working capital or savings may be invented. Fiber stays optional.

## Acceptance evidence

Deliver the working revamp, source-grounded design rationale, before/after screenshots,
changed-step comparison and tests. Exercise order creation, finance preparation,
approval, initiation, partial receipt, fee shortfalls, duplicate submits, stale edits,
persistence, dataset isolation, keyboard and phone layouts. Test the integrated
experience, not merely isolated components. Clearly distinguish observed checks from
unmeasured claims about employee speed, market success or competition outcomes.
