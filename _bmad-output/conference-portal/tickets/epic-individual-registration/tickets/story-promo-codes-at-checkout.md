---
id: 2
type: story
title: "Promo codes lower the price at checkout"
parent: epic-individual-registration
covers: ["E02-REQ-30", "E02-REQ-31", "E02-REQ-32", "E02-REQ-33", "E02-REQ-34"]
okrs: []
invariants: ["INV-13", "INV-14", "INV-17"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md"]
after: [4]
refined: false
hitl: false
risk: medium
---

# Promo codes lower the price at checkout

## Description

A buyer enters a promo code in checkout step 3; each covered ticket is discounted and the summary shows the discount, or the code is refused with its reason. The discount is stored per ticket so invoices and later credit notes stay exact, and the code's use is recorded against the paid order. This story waits on the promo code rules.

## Requirements

- **E02-REQ-30 — Apply promo code:** WHEN a buyer enters an active promo code that covers a chosen ticket type, checkout shall discount each covered ticket.
- **E02-REQ-31 — Refused promo code:** IF a promo code is unknown, expired, used up or covers no chosen ticket type, THEN checkout shall refuse it with the reason.
- **E02-REQ-32 — Discount per ticket:** The database shall apply a discount per ticket and give any remainder cent to the first tickets of the line.
- **E02-REQ-33 — Promo use recorded:** WHEN an order with a promo code is paid, the database shall record the code's use against that order.
- **E02-REQ-34 — Discount shown:** WHILE a promo code applies, the order summary shall show the discount before payment.

## Invariants & Boundaries

- Binding invariants: `INV-13` (components), `INV-14` (accessibility), `INV-17` (cents, VAT-inclusive)
- Must not change: the order total sent to PayFast equals the sum of the stored per-ticket gross amounts (AD-13).
- Out of this story: creating and editing promo codes (epic-organiser-console slice A).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-30, E02-REQ-34 | Active code covering the chosen type | Each covered ticket discounted; summary shows the discount row | UI test + pgTAP |
| E02-REQ-31 | Unknown, expired, used-up and wrong-type codes | Each refused with its own reason; total unchanged | Vitest |
| E02-REQ-32 | Discount that does not divide evenly over 3 tickets | Remainder cent on the first ticket; ticket sum equals line total | pgTAP |
| E02-REQ-33 | Paid order with a code | One use row linked to the order | pgTAP |

Verify: On staging, a valid code lowers two covered tickets and the summary shows the discount; an expired code is refused with its reason.

## References

- parent — _bmad-output/conference-portal/tickets/epic-individual-registration/epic-individual-registration.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 1, steps 5 and 6)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-13), section Explicitly deferred decisions (promo code rules)

## Notes

- Open question: promo code rules (one or several codes per order; percentage or fixed discount; combined with early-bird or not; use limit counts orders or tickets). Settle with John (product) and Winston (E02 arch-epic) before refining; the entry carries this as `unknown`.
