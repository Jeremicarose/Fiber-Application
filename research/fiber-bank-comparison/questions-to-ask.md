# Questions to ask to get the required information

Use these to collect the evidence that is currently marked **UNKNOWN** in `evidence-register.md` (E11–E18) and to fill `data-collection-template.csv`.

## Rules when asking (send this with the questions)

- Ask for **redacted real records**, not estimates — bank statements, remittance advices, FX confirmations, transaction confirmations. Strip account numbers, names and references; keep a fake record ID.
- **One payment per row.** Keep **incoming** (client → Akeenah) and **outgoing** (Akeenah → supplier) as separate records.
- If a value is not available, answer **"UNKNOWN"** — do **not** write `0`. Zero means "confirmed no charge".
- Give timestamps with timezone, ideally ISO: `YYYY-MM-DDThh:mm:ssZ`.
- Ask for **20–30 recent payments per major corridor**, both directions.

---

## 1) Finance / Operations — bank-route transaction evidence

_Target: fill the 25 CSV columns for real historical payments._

1. Give me 20–30 recent international payments, split into **incoming** and **outgoing**, for each corridor you use (Kenya, UK, Ghana, India, Senegal, Tanzania, China). For each one, provide a redacted statement or remittance advice.
2. What was the **obligation amount** and what amount was **actually initiated**? (If different, why?)
3. How much **arrived in the recipient's account**, and how much was **usable/spendable** (not on hold)? Give the dates for each.
4. For each payment, give the four timestamps: **approved**, **initiated**, **received/credited**, **funds usable**. Include weekends/public holidays if they caused delays.
5. Break down **every charge**: sending bank fee, intermediary/correspondent fee, receiving bank fee, and any other documented charge. Give amounts and currency for each.
6. Who **paid each fee** — Akeenah (sender), the recipient, or shared? Was any fee **deducted from the principal**? What document proves the agreement?
7. What **FX rate was actually applied**, what was the reference/mid rate at that time, and what was the resulting spread cost? Which provider gave the quote?
8. Were any payments **delayed, rejected, returned, or investigated**? How long, and why? Any manual follow-up or extra staff time?
9. Confirm the currencies actually used (KES / USD / EUR / others) and which corridors use which.
10. How confident are you in each record — high (statement in hand), medium (system + memory), low (estimate only)?

## 2) Management — verify the reported figures

_Target: E11, E12, E13, E14._

11. The "~USD 245 charge" — which transactions exactly? What currency, corridor, direction, and fee breakdown? Is it typical or an outlier?
12. The "KES 2,000,000 annual loss" — what is it made of? Bank fees, FX spread, delays, failed payments, write-offs, staff time? Over what period and how many transactions?
13. The "2+ day delay" — is that settlement to the bank, or until the recipient could actually use the money? Which corridors are worst?
14. Who are the top 5 suppliers by payment value, and what do they actually get paid in (currency and bank country)?

## 3) Suppliers — acceptance and usability of digital assets

_Target: E16. Do not contact them without authorization._

15. Can you receive payment in a stable digital asset on a specific network (e.g. USDT/USDC on a named chain)? If yes, which asset and network?
16. If you receive it, can you **use it directly** for your own supplier payments, or must you convert to fiat?
17. Who would convert it to fiat for you, and what **fees, spread, limits, and time to bank credit** do they quote?
18. Can you withdraw to your local bank/mobile money, and how long until funds are usable?
19. What evidence can you provide (a written confirmation, a screenshot of a received payment, an exchange quote)?

## 4) On/off-ramp providers or FX desk — real quotes

_Target: E17. Needed for Scenarios B and C._

20. For converting fiat (KES/USD/EUR) into a named stable asset: what are the **fees, spread, minimum, KYC/AML requirements, and time to asset availability**?
21. For converting that asset back to fiat in Kenya / China / India / Senegal / Tanzania / Ghana / UK: what are the **fees, spread, limits and SLA to bank credit**?
22. Do you support the specific corridors and currencies Akeenah uses? If not, which ones are unavailable?
23. Give a written quote valid for a defined period, including all-in cost per USD 10,000.

## 5) Engineering / Fiber technical owner — production feasibility

_Target: E18. Needed before any pilot._

24. Which official Fiber SDK version and node release would we pin, and where is the verified node/RPC endpoint?
25. Which **asset and network** would be used, with token script/contract, decimals, and confirmed support on both sides?
26. Are there **funded channels / a working route** to the supplier's node? Who funds them, and what is the capital lockup and on-chain cost?
27. Can we demonstrate invoice creation, payment, authoritative status, expiry, failure and duplicate handling on testnet — with recorded responses?
28. What are the node hosting, monitoring, key custody and recovery costs?
29. Confirm whether **any real-value Fiber payment has ever been executed** by Akeenah. (Current code says none.)

## 6) Compliance / Legal — gating items

30. Are stablecoin receipts/payments permitted for Akeenah and its suppliers in each jurisdiction? Any sanctions/KYC/AML or licensing restrictions?
31. How would a digital-asset receipt be recorded for accounting/tax purposes, and what evidence is required?

---

## What each answer unlocks

| Question group | Fills              | Unblocks                                    |
| -------------- | ------------------ | ------------------------------------------- |
| 1              | All 25 CSV columns | Real bank-route cost & usable-time baseline |
| 2              | E11–E14            | Verifies or rejects the reported figures    |
| 3              | E16                | Scenario A / B acceptance assumption        |
| 4              | E17                | Scenario B / C cost & time estimates        |
| 5              | E18                | Production feasibility & pilot readiness    |
| 6              | new                | Go/No-Go compliance gate                    |

**Stop condition:** until groups 1, 3 and 4 have real evidence, `decision.md` stays **"do not adopt"** — no amount of internal modeling changes that.
