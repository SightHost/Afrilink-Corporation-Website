---
type: epic
title: "Refund requests"
parent: conference-portal
covers: ["CAP-6"]
okrs: ["OKR-3", "OKR-6"]
invariants: ["INV-2", "INV-6", "INV-11", "INV-12", "INV-16"]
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

# Refund requests

## Description

A refund request from the delegate portal, approval by the event team, the refund paid by finance through the PayFast Refunds API or recorded manually, the ticket voided, and a credit note. Source: PRD Epic Map `E04`.

## Outcome

Delegates get refund decisions within 10 business days (`OKR-6`) without emailing Afrilink (`OKR-3`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-3 | Ticket and refund queries resolved in the portal | 0% | 50% | 75% | 90% | Portal actions ÷ (portal actions + tagged support emails), after the event | E04 |
| OKR-6 | Refund request to paid or declined | Not tracked | 10 business days | 5 business days | 2 business days | Refund request timestamps, monthly | E04 |

## Invariants

- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-6 — Void tickets:** IF staff scan a void ticket, THEN the check-in app shall refuse admission.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.

## Done when

- A delegate requests a refund, the event team approves it, and the money is returned.
- The refunded ticket no longer scans (`INV-6`) and a credit note is on record in the unbroken sequence (`INV-12`).
- A R5 live refund passes in production before sales open (gate 1).

## Boundaries

- Non-goal: delegate-to-delegate ticket transfer (`OQ-9`).
- Touch point: console slice D (refund approvals); owner: epic-organiser-console.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map

## Notes

- Open question: Refund policy — who, until when, and whether the original payment fee is kept (`OQ-3`). Owner: Afrilink with legal.
- Note: until this epic ships, refunds are processed manually and logged.
