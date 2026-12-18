# Akeenah Flow — submission draft

Complete the marked fields before submitting. The public user guide is at `/docs/`.

## Project

**Akeenah Flow** helps finance and procurement teams follow client and supplier payments
from an order through approval, receipt and usable funds. It combines ordinary payment
records with a controlled demonstration of verified Fiber testnet receipts.

**Hosted application:** add the current URL from `artifacts/public-demo/url.txt`.
**Documentation:** the same URL followed by `/docs/`.
**Video:** PENDING — not recorded yet.
**Team name and members:** PENDING — enter the actual names and roles.
**Code:** https://github.com/Jeremicarose/Fiber-Application — ensure judges receive the final
working-tree version; recent changes have not been committed or pushed.

## Who it is for

The initial audience is finance and procurement staff coordinating client receivables
and supplier payments at Akeenah. The proposed broader audience is similar businesses
managing cross-border supplier orders. That broader demand is a hypothesis, not proven adoption.

The problem is keeping an agreed amount, approval, bank reference, recipient receipt and
remaining balance together. A transfer marked sent does not prove that the supplier
received the full amount or can use it.

## Product and Fiber use

Users save companies and currencies, create orders, prepare payment obligations and obtain
approval. Finance records bank transfers made externally and checks receipt and fees.

For the controlled Fiber path, the app validates the recipient invoice, records the attempt
before sending, and checks both nodes before recording receipt. A genuine 2.00 SUSD transfer
on CKB testnet was independently verified. An uncertain outcome does not trigger a blind resend.

This is not a USD/KES conversion service. SUSD is a test asset. The publicly hosted demo blocks
execution and uses fictional records; the real local Fiber evidence is documented in
`docs/fiber-p0-verification.md`.

## Evidence and market position

The prototype has automated workflow tests and real-browser checks. These establish software
behavior, not product-market fit. Bank-cost research separates observations from assumptions;
no measured savings, paying customers, supplier adoption or conversion partnerships are claimed.

Spreadsheets, messages, bank portals and accounting tools are the current alternative workflow.
Our hypothesis is that a connected order/payment record reduces follow-up and makes differences
easier to explain. Fiber adds direct network receipt evidence where both parties accept the same
supported digital asset. It does not solve missing working capital or fiat withdrawal access.

## Proposed first pilot and acquisition

Start with a small, consented Akeenah pilot: one finance operator, one approver and a few
supplier relationships. Observe ordinary payment follow-up before and after using Flow.
Measure time to answer payment-status questions, manual follow-ups, missing evidence and unresolved
amount differences. Ask whether the team would continue using it and what it would pay.

Expand through referrals from participating finance teams only after that evidence exists.
A workspace subscription is a possible business model; pricing and willingness to pay remain
unvalidated. Add actual customer feedback here before claiming user validation.

## Roadmap

1. Complete the judge demo and document feedback from real target users.
2. Activate and verify Keyway email onboarding and exact-token channel compatibility.
3. Give suppliers distinct verified receiving identities and define company wallet custody.
4. Add operational recovery and stronger deployment/security coverage.
5. Evaluate funding, conversion and withdrawal providers using real quotes and supplier consent.

## Limits and AI use

Keyway is integrated but not activated with a real app ID. Mainnet, fiat funding/withdrawal,
public route availability and production custody are not signed off. Dependency audit findings
remain documented. The temporary hosted URL depends on the demonstration computer staying online.

AI assisted implementation, investigation, regression tests and documentation. Human business
review and an independent browser audit guided corrections. Attach eligible AI-tooling receipts
only if claiming the allowance; no purchase amount or eligibility is assumed here.
