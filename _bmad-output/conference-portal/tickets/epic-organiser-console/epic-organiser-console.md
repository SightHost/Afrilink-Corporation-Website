---
type: epic
title: "Organiser console"
parent: conference-portal
covers: ["CAP-8"]
okrs: ["OKR-4"]
invariants: ["INV-3", "INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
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
| OKR-4 | Direct edits outside the portal, per event | All manual | ≤ 10 | 0 in event season | 0, no developer needed | Audit log plus logged manual SQL changes, after the event | 1, 3 (slice A) |

## Invariants

- **INV-3 — Capacity hold:** IF a payment arrives for a sold-out ticket type, THEN the portal shall hold the order without tickets until the event team decides.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.

## Requirements

Slice A (events, ticket types with early-bird windows, promo codes, orders list) only. Slices B–D add `E06-REQ-xx` lines when E03, E05 and E04 are refined.

- **E06-REQ-01 — Draft event:** WHEN an event team user saves a new event, the console shall store it as a draft.
- **E06-REQ-02 — Cover image:** WHEN an event team user uploads a cover image, the portal shall store it compressed to 300 KB or less.
- **E06-REQ-03 — Ticket type:** WHEN an event team user saves a ticket type, the console shall store its full price, capacity and sales window.
- **E06-REQ-04 — Early-bird window:** WHERE a ticket type has an early-bird price, the console shall require an early-bird window for it.
- **E06-REQ-05 — Window inside sales:** IF an early-bird window falls outside its ticket type's sales window, THEN the console shall refuse it.
- **E06-REQ-06 — Publish:** WHEN an event team user confirms "Publish event", the database shall set the event published.
- **E06-REQ-07 — Publish blocked:** IF a draft event has a blocking problem, THEN the console shall refuse to publish and list each problem.
- **E06-REQ-08 (OKR-4) — Audited changes:** Every console change shall go through a database function that writes an audit row.
- **E06-REQ-09 — Promo code:** WHEN an event team user saves a promo code, the console shall store its ticket types, discount, validity window and use limit.
- **E06-REQ-10 — Duplicate promo code:** IF a promo code matches another code for the same event, THEN the console shall refuse it.
- **E06-REQ-11 — Orders list:** WHEN an event team user opens Orders, the console shall list the event's orders with status, buyer, total and created time.
- **E06-REQ-12 — Status counts:** The orders list shall show the number of orders in each status for the selected event.
- **E06-REQ-13 — Order filters:** WHEN a user filters by status or searches by reference, name or email, the console shall list only matching orders.
- **E06-REQ-14 — Order detail:** WHEN an event team user opens an order, the console shall show its lines, delegates, tickets, payments, notices and invoice.
- **E06-REQ-15 — Accept on-hold order:** WHEN an event team user accepts an on-hold order with a reason, the database shall set the order paid.
- **E06-REQ-16 — Tickets on acceptance:** WHEN an on-hold order is accepted, the database shall issue one ticket per named delegate.
- **E06-REQ-17 — Reason required:** IF an event team user accepts an on-hold order without a reason, THEN the console shall refuse the action.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | Slice A: the event team sets up an event with ticket types and early-bird prices, and publishes it | E06-REQ-01..08 | INV-7, INV-11, INV-13, INV-14, INV-15 | OKR-4 |
| **2** | Slice A: the event team creates promo codes for ticket types | E06-REQ-09..10 | INV-7, INV-13, INV-14, INV-15 | — |
| **3** | Slice A: the event team finds any order, sees its payments and invoice, and decides on-hold orders | E06-REQ-11..17 | INV-3, INV-7, INV-11, INV-13, INV-14, INV-15 | OKR-4 |

## Done when

- The event team sets up, publishes and runs an event with no direct database edits.
- Every console change writes an audit row (`INV-11`).
- A delegate cannot reach any console screen or `/api/admin/*` route.

## Boundaries

- Non-goal: a console for other organisers.
- Touch point: each slice waits on the records it manages — slice A on E02, B on E03, C on E05, D on E04.
- Touch point: promo code and order records and their transition rules are owned by epic-individual-registration; slice A adds admin functions and screens only.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, sections Capability map, Delivery sequence (step 2, slice A) (AD-7, AD-8, AD-20, AD-26, AD-28)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 4)

## Notes

- Decision (2026-12-14): Slices A–D are sliced as entries when E02 is refined, each with `after` on its providing epic's story.
- Decision (2026-12-14): Slice A is three entries (event setup and publish, promo codes, orders and on-hold decisions), each after the E02 story that creates its records (entry 1 after E02 story 3 for supplier settings; entries 2 and 3 after entry 1 because they live under its event pages and event switcher); the epic stays `refined: false` until slices B–D are written.
- Decision (2026-12-14): Accepting an on-hold order is a slice A console action (`INV-3`: "until the event team decides"); refunding an on-hold order stays with E04.
- Assumption: Missing supplier invoice details (`OQ-6`) count as a blocking problem for publishing an event, so no paid order can wait on an invoice that cannot be issued.
- Assumption: The console overview with sales `StatCard`s (UX Flow 4, step 5) ships with a later slice; slice A gives the per-status order counts.
- Open question: what counts as a blocking problem for publishing besides an invalid early-bird window and missing supplier details (for example, no ticket type on sale, or no cover image)?
