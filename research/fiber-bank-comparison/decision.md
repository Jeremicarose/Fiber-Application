# Decision (evidence-based)

## 1) What does Akeenah’s current bank route actually cost?

**UNKNOWN.** No redacted real transaction records were available. Reported anchors exist but are unverified: ~USD 245 charges (some tx) and ~KES 2,000,000 annual loss (no breakdown) [EMPLOYEE-QUOTE/UNVERIFIED; README flags as unverified]. The system can _record_ costs (bank/intermediary/other/FX, fee responsibility, reconciliation) but contains no evidenced historical bank dataset to total.

## 2) What does the complete Fiber route cost (to usable funds)?

**UNKNOWN / route-dependent.**

- Scenario A (asset→asset, no conversion): marginal transfer cost plausibly near-zero, but **not production-verified** (no node/channels/asset/supplier acceptance) [ASSUMPTION].
- Scenario B (Akeenah acquires asset): adds acquisition fee+FX spread+funding — **no quotes** [UNKNOWN].
- Scenario C (supplier needs fiat): adds supplier off-ramp+withdrawal+spread — **no quotes; may be unavailable** [UNKNOWN]. Fiber provider is disabled (503) [VERIFIED-CODE].

## 3) Is Fiber cheaper/faster for Akeenah today?

**No evidence it is. Cannot claim yes.**

- Cheaper: unproven (bank actual unknown; Fiber end-to-end unknown). Scenario C likely erodes/negates savings.
- Faster to _network settlement_: plausible in Scenario A [PROVIDER-DOC general], but **not faster to usable fiat** without proven off-ramp. End-to-end usable time is UNKNOWN.

## 4) Recommendation

**DO NOT adopt Fiber for production supplier payments now.** Do not enable the disabled provider beyond verified boundaries. Use Akeenah Flow as the system of record for real bank-route evidence first.

## Next experiment (minimal, evidence-producing)

1. **Collect 20–30 redacted historical txs** (both directions, top corridors) using `data-collection-template.csv`; compute real bank all-in cost + usable-time distribution.
2. **Confirm supplier acceptance**: can target suppliers receive/hold/convert a specific stable asset legally/practically? record evidence.
3. **Get two real quotes per corridor**: (a) fiat→asset on-ramp for Akeenah, (b) asset→fiat off-ramp for supplier (fees, spread, limits, SLA to usable).
4. **Run a technical testnet dry-run** (no value) only to validate invoice/pay/status/idempotency against pinned SDK/node — _not_ economics.
5. **If (1)-(3) show positive break-even**, run one **small-value controlled pilot** with full timestamping and reconciliation in Akeenah Flow; compare matched obligation end-to-end.
6. **Go/No-Go gate:** proceed only if matched pilot shows lower total cost OR materially lower usable-time with acceptable risk/compliance, with documented evidence.

## Integrity statement

Conclusions based on code inspection and hypothetical modeling. No funds moved. No testnet tx treated as production proof. Reported USD 245 / KES 2m / 2-day figures remain unverified.
