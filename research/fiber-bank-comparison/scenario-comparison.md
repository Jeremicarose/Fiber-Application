# Scenario comparison (matched-obligation)

**All amounts/times below are HYPOTHETICAL unless marked.** They illustrate the formula and break-even; they are **not** evidence of Akeenah savings. Bank baseline uses reported (unverified) anchors only as sensitivity anchors, not facts.

## Common matched-obligation baseline (for comparison)

- Obligation: supplier must end up with **USD 10,000 usable** (or equivalent agreed value).
- Direction: **outgoing** Akeenah → supplier. Fee responsibility: assume sender bears network/bank fees unless stated; recipient usable amount is the success criterion.
- Starting point: payment approved (T=0). End point: supplier has **usable funds**.
- Corridors considered (hypothesis): Kenya (Akeenah, KES/USD) → China/India/etc. [EMPLOYEE-QUOTE/UNVERIFIED]

## Formulas [VERIFIED-CODE logic mirrored]

- `total_cost = sum(all documented fees) + FX_spread_cost + other` (no double-count).
- `absolute_saving = bank_total_cost - fiber_total_cost`
- `pct_saving = absolute_saving / bank_total_cost * 100` (only if bank_total_cost known > 0)
- `elapsed_usable = t_usable - t_approved`

## Scenario A — Both parties already hold compatible digital asset (MOST FAVORABLE, narrow)

**Assumptions [ASSUMPTION]:** Akeenah already holds USD-stable-equivalent asset supported on Fiber; funded channel/liquidity exists; supplier accepts same asset and can use it directly (no conversion/withdrawal); compliance cleared.

| Component                            | Bank route (hypothetical anchor) |   Fiber route (hypothetical) | Evidence                                         |
| ------------------------------------ | -------------------------------: | ---------------------------: | ------------------------------------------------ |
| Sending/intermediary/receiving fees  |       USD 245 (reported) OR 0–50 |           ~0–1 (network/ops) | bank=EMPLOYEE-QUOTE/UNVERIFIED; fiber=ASSUMPTION |
| FX conversion cost                   |       0 (if already USD) to 1–3% |            0 (no conversion) | ASSUMPTION                                       |
| Channel funding/liquidity (marginal) |                              n/a |           UNKNOWN (sunk/ops) | UNKNOWN                                          |
| Off-ramp/conversion                  |                                0 |               0 (not needed) | ASSUMPTION                                       |
| **Total cost (USD 10,000)**          |   **USD 245 (anchor) / UNKNOWN** | **~USD 0–5 + ops (UNKNOWN)** | HYPOTHETICAL                                     |
| Time: approved→initiated             |   minutes–hours (business hours) |                      minutes | ASSUMPTION                                       |
| Time: initiated→received (network)   |                 same day–2+ days |   seconds–minutes (if route) | bank=EMPLOYEE-QUOTE; fiber=PROVIDER-DOC general  |
| Time: received→usable                |                  0–1 day (holds) |           ~0 if asset usable | ASSUMPTION                                       |
| **Elapsed to usable**                |  **hours to 2+ days (reported)** |      **minutes (best case)** | HYPOTHETICAL                                     |

**Result (hypothetical):** Fiber _could_ be cheaper/faster **only under all assumptions above**. **NOT production-verified.** Break-even irrelevant if both sides already hold asset (fiber marginal ~0) — but real barrier is prerequisite holding/acceptance.

## Scenario B — Akeenah must acquire digital asset; supplier can use asset (no off-ramp)

**Assumptions [ASSUMPTION]:** Akeenah converts KES/USD fiat→asset (fee+spread); funds channel; supplier uses asset directly.

| Component                    |               Bank (USD 10,000) |                     Fiber | Evidence         |
| ---------------------------- | ------------------------------: | ------------------------: | ---------------- |
| Bank fees (all-in)           |                    245 (anchor) |                         0 | QUOTE/ASSUMPTION |
| Fiat→asset acquisition fee   |                               0 |         10–100 (0.1–1.0%) | ASSUMPTION       |
| FX spread (acquisition)      | 0–300 (0–3%) depending corridor |           10–200 (0.1–2%) | ASSUMPTION       |
| Channel funding/on-chain     |                               0 |                      1–20 | ASSUMPTION       |
| Fiber transfer               |                               0 |                      ~0–1 | ASSUMPTION       |
| Supplier conversion/off-ramp |                               0 |                         0 | ASSUMPTION       |
| **Total**                    |      **245–545 (illustrative)** | **21–321 (illustrative)** | HYPOTHETICAL     |

**Result (hypothetical):** Fiber cheaper when `acquisition_fee + spread + funding < bank_fees + bank_FX`. **Sensitive to spread.** Time may improve on transfer leg but acquisition/KYC can dominate. **UNVERIFIED** (no real quotes).

## Scenario C — Supplier needs fiat (complete route)

**Assumptions [ASSUMPTION]:** Akeenah acquires asset; Fiber transfer; supplier converts asset→local fiat and withdraws to bank; funds usable.

| Component                               |         Bank (USD 10,000) |          Fiber end-to-end | Evidence      |
| --------------------------------------- | ------------------------: | ------------------------: | ------------- |
| Akeenah acquisition fee+spread          |                         0 |                    20–300 | ASSUMPTION    |
| Channel/liquidity                       |                         0 |                      1–20 | ASSUMPTION    |
| Fiber transfer                          |                         0 |                      ~0–1 | ASSUMPTION    |
| Supplier off-ramp conversion fee+spread |                         0 |                    20–400 | ASSUMPTION    |
| Supplier withdrawal/bank fee            |                         0 |                      0–50 | ASSUMPTION    |
| Bank total (all-in)                     |    245 (anchor) or 50–500 |                         — | QUOTE/UNKNOWN |
| **Total**                               | **50–500 (illustrative)** | **41–771 (illustrative)** | HYPOTHETICAL  |

**Result:** **UNAVAILABLE/UNPROVEN for decision.** Fiber can be _more expensive_ once both-side conversion+off-ramp included. Also may be **slower end-to-end** if off-ramp takes days / compliance holds. Mark **Scenario C = UNAVAILABLE** until a credible, compliant off-ramp route per corridor is evidenced with quotes and timed pilot.

## Matched-comparison integrity note

No unrelated payments compared. All scenarios use same obligation (USD 10,000), same success criterion (supplier usable funds), same start (approved). Real comparison requires real redacted matched txs (see template).
