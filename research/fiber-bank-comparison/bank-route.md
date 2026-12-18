# Existing bank route (Akeenah) — workflow & measurement

## Status

**No verified historical bank records available.** All timings/costs below are a measurement framework + hypotheses to confirm. Reported figures (~2 days, ~USD 245, KES 2m/yr) are **[EMPLOYEE-QUOTE/UNVERIFIED]** and must not be treated as facts.

## Workflow (hypothesis to confirm with finance/ops)

1. **Client RFQ → Akeenah** (request for quotation). [ASSUMPTION]
2. **Akeenah sources supplier** (often international, e.g., China) and receives supplier quotation. [ASSUMPTION]
3. **Akeenah adds margin** and issues client quotation; client confirms order. [ASSUMPTION]
4. **Client pays Akeenah (incoming)** — bank/mobile money/SWIFT/etc., currency KES/USD/EUR as agreed. [ASSUMPTION]
5. **Akeenah pays supplier (outgoing)** — international bank transfer (SWIFT/correspondent) in supplier currency. [ASSUMPTION]
6. **Supplier fulfils order** after funds usable/confirmed. [ASSUMPTION]

**Keep incoming and outgoing separate** (different payer/payee, fees, FX, timing, failure modes).

## What the system can record today [VERIFIED-CODE]

- Per payment (incoming/outgoing): expected/initiated/received/usable amounts (minor units), currencies + FX rate (receipt per 1 source), bank/intermediary/other fees, FX cost, deducted-fee amount + **fee responsibility** (unconfirmed/sender/recipient/shared) + agreement evidence, timestamps (requested/approved/initiated/received/usable), tx reference, status, audit events.
- Reconciliation: expected receipt = (initiated − deducted charges) × FX rate (rounded); discrepancies (initiated vs expected, received vs expected receipt, usable vs received); outstanding = max(0, expected − converted-receipt − agreed-recipient-fee-share).
- Metrics: approval/initiation/settlement/usability delays (only complete pairs), overdue by due date, totals per currency (no cross-currency summing).
- Limits: no bank API/statement import; no automatic FX quote; employee-observed timestamps; missing fees default to 0 in storage (ambiguous vs unknown) — **flag as measurement risk**.

## Cost model (bank route) — per matched obligation

**Total bank-route cost (obligation currency view) = sending bank fee + intermediary/correspondent fees + receiving bank fee + FX conversion cost (spread vs reference mid) + other documented charges.**

- Record who bore each fee (sender/recipient/shared) and whether deducted from principal. [VERIFIED-CODE supports fee responsibility]
- **FX cost:** use (executed rate vs reference mid at initiation time) × amount; do NOT double-count if fee already embedded — document method. [ASSUMPTION on method]
- Missing cost component = **UNKNOWN** (not 0).

## Time model (bank route)

- **End-to-end usable time** = (funds usable by recipient) − (payment approved). [aligns with product metric]
- Stage times: approval delay (requested→approved), initiation delay (approved→initiated), bank/network settlement (initiated→received/credited), credit-to-usable (received→usable).
- Distinguish **bank processing/settlement** from **funds usable** (holds, compliance checks, banking hours/weekends/time zones). [ASSUMPTION]

## Known/unknown

| Item                                                    | Value                                                    | Status                                   |
| ------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------- |
| Avg/median international transfer time                  | ~2 days (reported)                                       | EMPLOYEE-QUOTE/UNVERIFIED                |
| Fee per tx                                              | ~USD 245 (reported, some tx)                             | EMPLOYEE-QUOTE/UNVERIFIED                |
| Annual loss                                             | KES 2,000,000 (reported)                                 | EMPLOYEE-QUOTE/UNVERIFIED (no breakdown) |
| Corridors/currencies                                    | KES/USD/EUR; China/India/Senegal/Tanzania/Kenya/UK/Ghana | EMPLOYEE-QUOTE/UNVERIFIED                |
| Actual fee breakdown, FX spreads, rejection/delay rates | —                                                        | UNKNOWN                                  |
| Who bears fees per corridor                             | —                                                        | UNKNOWN                                  |

## Evidence to collect (minimum)

Per historical tx (redacted): direction, corridor, currencies, obligation/initated/received amounts, all 4 timestamps (approved/initiated/received/usable), each fee + who paid, executed FX rate + reference mid + spread cost, evidence source (statement/remittance advice), delays/rejections/manual interventions, confidence. Use `data-collection-template.csv`.
