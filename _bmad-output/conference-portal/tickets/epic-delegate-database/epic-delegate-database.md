---
type: epic
title: "Delegate database and invitations"
parent: conference-portal
covers: ["CAP-9"]
okrs: ["OKR-7"]
invariants: ["INV-7", "INV-10", "INV-11", "INV-16"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
companions:
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
  - _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
after: []
refined: false
risk: medium
---

# Delegate database and invitations

## Description

One delegate record per person across events with ticket and attendance history, consent records, pre-filled details for returning delegates, and invitations to the next edition sent only to consenting delegates. Source: PRD Epic Map `E07`.

## Outcome

At least 20% of next year's delegates are returning delegates (`OKR-7`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-7 | Returning delegates ÷ all delegates | Not measured | 20% | 35% | 50% | Delegate records linked across events, after each event | E07 |

## Invariants

- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-10 — Consent before contact:** The portal shall send future-event invitations only to delegates with recorded opt-in consent.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.

## Done when

- The event team sends next-edition invitations only to consenting past delegates (`INV-10`).
- A returning delegate's details are pre-filled at checkout.
- Anonymising a delegate leaves their tax documents unchanged (`INV-16`).

## Boundaries

- Non-goal: marketing campaign tooling beyond invitations.
- Touch point: consent capture at checkout; owner: epic-individual-registration.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map
