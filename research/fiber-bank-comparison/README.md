# Fiber vs Bank Route — Cost & Time Validation (Akeenah Flow)

**Date:** 2026-12-15 (workspace date)  
**Status:** Evidence-limited desk validation. **No real money sent. No Fiber transaction executed. No suppliers contacted.**

## Objective

Determine, for the _same payment obligation_, whether the complete Nervos Fiber payment route delivers usable funds to the recipient at lower **total cost** or in **less end-to-end time** than Akeenah Group’s existing international bank-transfer process.

## Central question

> For the same payment obligation, does the complete Fiber payment route deliver usable funds to the recipient at a lower total cost or in less time than the existing bank route?

## Bottom line (evidence-based)

- **Bank route actual cost/time:** **UNKNOWN (not evidenced).** The repo contains only _reported, unverified_ figures (≈2+ day delays; some charges ~USD 245; “KES 2m annual loss” unverified/broken down nowhere). No real/redacted bank records were available in the workspace.
- **Fiber route actual cost/time to usable fiat:** **UNKNOWN / UNAVAILABLE for production.** Fiber network transfer itself is technically documented, but Akeenah’s Fiber provider is intentionally **disabled** (no verified SDK/node/network/asset/funded channel/supplier acceptance). Fiat on/off-ramp, FX, liquidity, and supplier conversion/withdrawal are **outside Fiber** and unverified.
- **Decision:** **Cannot claim savings or speed improvement.** Fiber is _only plausibly advantageous_ in the narrow scenario where both sides already hold the exact compatible digital asset and can use it without conversion (Scenario A) — but even that is **not production-verified** for Akeenah. For real supplier payouts requiring fiat (Scenario C), the route is **UNAVAILABLE/UNPROVEN** until on/off-ramp + supplier acceptance are evidenced.

## Methodology (what was done)

1. **Code/architecture inspection (verified):** read `README.md`, `docs/architecture.md`, `docs/fiber-integration.md`, `docs/verification.md`, `docs/implementation-plan.md`, `shared/domain.ts`, `server/*` (service/db/validation/auth/routes), `server/providers/*`, tests. Confirmed actual vs simulated capabilities.
2. **Financial-model validation (verified in code + isolated DB):** confirmed amount math is integer-minor-unit, FX is rational/rounded, fees/FX separated, deducted-fee responsibility handled (unconfirmed/sender/recipient/shared), unknown != zero, receipt≠usable, incoming/outgoing separated. Reproduced the documented $1,000/$245 deducted/$755 received case: outstanding = $245 when fee responsibility unconfirmed (correct).
3. **Route mapping:** documented bank vs Fiber steps, who/what/cost/time/risk/evidence per step (see `bank-route.md`, `fiber-route.md`).
4. **Scenario comparison & sensitivity (labelled hypothetical):** built matched-obligation models for Scenarios A/B/C with explicit formulas and break-even; all inputs marked assumption/unknown where not evidenced (see `scenario-comparison.md`, `sensitivity-analysis.md`).
5. **Evidence register:** every key claim tagged (verified-code / verified-record / provider-doc / employee-quote / simulation / assumption / unknown).

## What this is NOT

- Not a proof of savings, speed, supplier acceptance, or production readiness.
- Not a testnet/mainnet payment. No Fiber execution was attempted (provider rejects with 503).
- No existing business records altered. No secrets/real account details collected.

## Deliverables

- `evidence-register.md` — sources, confidence, gaps.
- `bank-route.md` — verified/assumed bank workflow & cost/time structure.
- `fiber-route.md` — technical/commercial Fiber requirements & gaps.
- `scenario-comparison.md` — A/B/C matched comparisons (hypothetical where noted).
- `sensitivity-analysis.md` — break-even & sensitivity.
- `data-collection-template.csv` — fields Akeenah must supply (redacted).
- `decision.md` — go/no-go and next experiment.
