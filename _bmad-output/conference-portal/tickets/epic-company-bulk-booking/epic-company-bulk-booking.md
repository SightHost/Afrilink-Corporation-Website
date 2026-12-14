---
type: epic
title: "Company bulk booking"
parent: conference-portal
covers: ["CAP-3"]
okrs: ["OKR-1", "OKR-5"]
invariants: ["INV-2", "INV-7", "INV-11", "INV-12", "INV-16", "INV-17"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
companions:
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
  - _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
after: []
refined: false
risk: high
---

# Company bulk booking

## Description

A company account, a bulk order with a pro-forma invoice, payment by card or EFT, finance matching of EFT payments, unassigned tickets, and the booker naming or replacing delegates. Source: PRD Epic Map `E03`.

## Outcome

Company bookers buy in bulk and have every ticket issued within 2 business days of confirmed payment (`OKR-5`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Paid orders ÷ checkouts started, per event | Not measured | 60% | 75% | 85% | `orders` by status, weekly in sales and at close | E03 |
| OKR-5 | Confirmed company payment to all tickets issued | No flow | 2 business days | Same day | Automatic on match | Booking paid and ticket issued timestamps, monthly | E03 |

## Invariants

- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money in ZAR cents, with VAT and PayFast fees inside the advertised price.

## Done when

- A booker buys 20 tickets by EFT, finance confirms the payment, the booker names 20 delegates, and each delegate receives a ticket.
- Replacing a delegate voids the old ticket and issues a new one, with an audit row (`INV-11`).

## Boundaries

- Non-goal: credit terms beyond what `OQ-7` settles.
- Touch point: console slice B (EFT matching, company bookings); owner: epic-organiser-console.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map

## Notes

- Open question: pro-forma validity, whether seats are held while awaiting EFT, credit terms, B-BBEE documents (`OQ-7`). Owner: Afrilink finance.
- Open question: EFT reference format and matching rules (`OQ-6`). Owner: Afrilink finance.
