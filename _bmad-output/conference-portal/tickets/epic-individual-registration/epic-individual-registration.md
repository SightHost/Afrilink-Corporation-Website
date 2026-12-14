---
type: epic
title: "Individual registration and checkout"
parent: conference-portal
covers: ["CAP-2", "CAP-4"]
okrs: ["OKR-1", "OKR-8"]
invariants: ["INV-2", "INV-3", "INV-7", "INV-8", "INV-9", "INV-12", "INV-13", "INV-14", "INV-15", "INV-16", "INV-17"]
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

# Individual registration and checkout

## Description

A delegate buys tickets for one or more named people, with early-bird prices or a promo code, pays through PayFast's hosted page at the advertised all-inclusive price, and receives a tax invoice. Over-capacity late payments go on hold. Extends today's checkout, ITN handling and ticket email. Source: PRD Epic Map `E02`.

## Outcome

Individual delegates buy named tickets without help, with checkout completion at or above 60% (`OKR-1`) and absorbed PayFast fees at or below 3.3% of revenue (`OKR-8`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Paid orders ÷ checkouts started, per event | Not measured | 60% | 75% | 85% | `orders` by status, weekly in sales and at close | E02 |
| OKR-8 | PayFast fees absorbed (before VAT) ÷ ticket revenue | No sales | ≤ 3.3% | ≤ 2.8% | ≤ 2.3% | PayFast statements against revenue, after sales close | E02 |

## Invariants

- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-3 — Capacity hold:** IF a payment arrives for a sold-out ticket type, THEN the portal shall hold the order without tickets until the event team decides.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-8 — Secrets stay server-side:** The browser shall never receive the Supabase secret key, the PayFast passphrase or the Resend API key.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money in ZAR cents, with VAT and PayFast fees inside the advertised price.

## Done when

- A delegate buys two tickets for two named people with a promo code; each receives their own QR ticket and the buyer receives a tax invoice.
- A payment for a sold-out ticket type leaves the order on hold with no tickets (`INV-3`).
- Concurrent document issue leaves no gaps in the tax invoice sequence (`INV-12`, pgTAP gate 2).
- A sandbox purchase passes end to end on staging and a R5 live purchase passes in production (gate 1).

## Boundaries

- Non-goal: company bookings, pro-formas and EFT (E03).
- Non-goal: refunds (E04).
- Touch point: console slice A (events, ticket types, promo codes, orders list); owner: epic-organiser-console.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map

## Notes

- Open question: Afrilink's VAT number, registered name and address for invoices (`OQ-6`). Owner: Afrilink finance.
- Open question: maximum tickets per order for individuals (`OQ-11`); architecture default stays 10.
- Open question: promo code rules (stacking, per-type limits, use counts) are deferred to this epic's arch-epic.
- Decision (2026-12-14): E02's PayFast ITN handling is ported from the SightHost platform's `supabase/functions/payfast-webhook/index.ts` (with `_shared/payfast/sign.ts` and `webhookMode.ts`, repo `SightHost/sighthost`). Keep: raw notice capture before any check, signature then amount-match enforcement, deterministic idempotency keys so PayFast retries never re-email, REVERSED/chargeback handling, failed-payment notices via the outbox, a billing alert on anomalies. Drop: subscriptions, installments, hosting, domain and service-order sagas, and the cPanel/customer-link side effects. Port from Deno Edge Function to the Worker (AD-1).
- Decision (2026-12-14): The ported ITN handler keeps AD-10's five hard checks (signature, merchant ID, source IP, amount, validate postback); SightHost's logging-only IP check is not adopted, though its source-IP logging is added. The validate postback alone does not prove the amount or the merchant. If PayFast changes its IP ranges, the IP list must be updated.
- Decision (2026-12-14): The hard source-IP check accepts PayFast's DNS-resolved hosts plus the ranges SightHost has observed in production, including `13.245.74.0/24` (PayFast's AWS Cape Town deployment, not in PayFast's published list). A notice that passes every check except the IP check is stored, leaves the order unpaid, and raises a finance alert, so a new PayFast range never silently loses a payment.
