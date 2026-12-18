# Sensitivity analysis & break-even (hypothetical)

**Labels:** all numbers ASSUMPTION unless stated. For decision support only — not evidence of savings.

## 1) Break-even formula

For a matched obligation amount `A` (in common currency):

- `Bank_total = bank_fixed_fees + A * bank_fx_pct + bank_other`
- `Fiber_total = akeenah_acquire_fee + A * acquire_spread_pct + channel_cost + fiber_fee + A * offramp_spread_pct + offramp_fee + withdraw_fee + other`
- **Fiber cheaper when:** `Fiber_total < Bank_total`
- **Absolute saving:** `Bank_total - Fiber_total`
- **% saving:** `(Bank_total - Fiber_total) / Bank_total * 100` (only if Bank_total known > 0)

## 2) Break-even on total Fiber variable cost (Scenario B/C)

Using reported bank anchor **USD 245** [EMPLOYEE-QUOTE/UNVERIFIED] as `Bank_total` (fees only, FX unknown) for a USD 10,000 payment:

- Fiber breaks even if total Fiber-side costs = **USD 245** (2.45% of 10,000).
- If Fiber-side costs = 1.0% (USD 100) → saving USD 145 (59%) — _hypothetical_.
- If Fiber-side costs = 3.0% (USD 300) → **loss** USD 55 (-22%).

**But** if real bank all-in is only USD 50 (possible for some corridors) [UNKNOWN], Fiber must be < USD 50 to win.

## 3) Amount sensitivity (fixed-fee vs percent-fee)

|                               Amount | Bank (assume $45 fixed + 0.8% FX = illustrative) | Fiber (assume 0.2% acquire + $5 + 0.2% offramp) | Which wins (illustrative) |
| -----------------------------------: | -----------------------------------------------: | ----------------------------------------------: | ------------------------- |
|                               $1,000 |                                              $53 |                                              $9 | Fiber                     |
|                              $10,000 |                                             $125 |                                             $45 | Fiber                     |
|                             $100,000 |                                             $845 |                                            $405 | Fiber                     |
| $10,000 (but bank fixed $245, no FX) |                                             $245 |                                             $45 | Fiber                     |

_Illustrative only._ Real corridors may flip this (high on/off-ramp minimums hurt small payments; bank negotiated rates help large).

## 4) FX/spread sensitivity (dominant driver)

For $10,000, each **1%** spread = **$100**.

- Scenario A (no conversion): spread irrelevant → Fiber advantage plausible.
- Scenario B (one conversion): Fiber wins if `acquire_spread% < bank_spread% + bank_fees/A`.
- Scenario C (two conversions): Fiber wins only if `(acquire_spread + offramp_spread)% + fixeds/A < bank_spread% + bank_fees/A`. Two-sided spread often erodes advantage.

## 5) Time sensitivity (value of time — ASSUMPTION, show separately)

If bank usable = 2 business days vs Fiber = 10 minutes (Scenario A only), time saved ~2 days. **Do NOT monetize** without Akeenah’s cost of capital / penalty terms. If Scenario C off-ramp adds 1–2 days, time advantage disappears.

## 6) What would confirm break-even (data needed)

- Real per-tx bank fee breakdown + executed FX vs mid (per corridor/currency).
- Real on-ramp quote (buy asset with KES/USD/EUR) incl. fees/spread.
- Real off-ramp quote (asset→supplier fiat) incl. fees/spread/withdrawal.
- Observed end-to-end timestamps (approved→usable) for both routes.
- Channel/liquidity ops cost amortization.
