---
type: epic
title: "Organiser console"
parent: conference-portal
covers: ["CAP-8"]
okrs: ["OKR-4"]
invariants: ["INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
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

# Organiser console

## Description

The Afrilink event team's console for events, ticket types, promo codes, orders and company bookings, refund approvals, sales and attendance figures, delegate exports, and user and role management. It ships in slices beside the epics whose records it manages. Source: PRD Epic Map `E06`.

## Outcome

Afrilink's event team runs an event with no direct database edits in event season (`OKR-4`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-4 | Direct edits outside the portal, per event | All manual | ≤ 10 | 0 in event season | 0, no developer needed | Audit log plus logged manual SQL changes, after the event | E06 |

## Invariants

- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.

## Done when

- The event team sets up, publishes and runs an event with no direct database edits.
- Every console change writes an audit row (`INV-11`).
- A delegate cannot reach any console screen or `/api/admin/*` route.

## Boundaries

- Non-goal: a console for other organisers.
- Touch point: each slice waits on the records it manages — slice A on E02, B on E03, C on E05, D on E04.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map

## Notes

- Decision (2026-12-14): Slices A–D are sliced as entries when E02 is refined, each with `after` on its providing epic's story.
