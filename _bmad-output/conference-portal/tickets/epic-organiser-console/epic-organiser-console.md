---
type: epic
title: "Organiser console"
parent: conference-portal
covers: ["CAP-8"]
okrs: ["OKR-2", "OKR-4"]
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
| OKR-4 | Direct edits outside the portal, per event | All manual | ≤ 10 | 0 in event season | 0, no developer needed | Audit log plus logged manual SQL changes, after the event | 1, 3 (slice A), 4 (slice C) |
| OKR-2 | Median seconds from QR scan to admit decision (read only; moved by E05) | Manual lookup | ≤ 10 s | ≤ 3 s | ≤ 1 s, also offline | `check_ins.decode_to_decision_ms` shown on the overview, event day | 5 (slice C) |

## Invariants

- **INV-3 — Capacity hold:** IF a payment arrives for a sold-out ticket type, THEN the portal shall hold the order without tickets until the event team decides.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.

## Requirements

Slice A (events, ticket types with early-bird windows, promo codes, orders list) is E06-REQ-01..17; slice C (check-in staff assignment, live attendance) is E06-REQ-18..27. Slices B and D add `E06-REQ-xx` lines when E03 and E04 are refined.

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
- **E06-REQ-18 — Check-in staff list:** WHEN an event team user opens an event's check-in staff tab, the console shall list the people assigned to that event.
- **E06-REQ-19 — Assign check-in staff:** WHEN an event team user assigns a person by email, the database shall grant that person `checkin_staff` for that event.
- **E06-REQ-20 — No account yet:** IF the email belongs to no portal account, THEN the console shall refuse the assignment and say the person must sign in once.
- **E06-REQ-21 — Remove check-in staff:** WHEN an event team user removes a person, the database shall revoke that person's `checkin_staff` for that event.
- **E06-REQ-22 (OKR-4) — Assignment audited:** WHEN check-in staff are assigned or removed, the database shall write an audit row.
- **E06-REQ-23 — Check-in role only:** IF an event team user grants or revokes a role other than `checkin_staff`, THEN the database shall raise `FORBIDDEN`.
- **E06-REQ-24 — Removal takes effect:** WHEN a person's assignment is removed, `has_role()` shall deny that person check-in rights for the event on the next request.
- **E06-REQ-25 — Live attendance:** WHEN an event team user opens the console overview, the console shall show the event's admitted count against its non-void tickets.
- **E06-REQ-26 — Attendance refresh:** WHILE the overview is open, the console shall refresh the attendance figures without a page reload.
- **E06-REQ-27 (OKR-2) — Door speed:** The console overview shall show the median decode-to-decision time of the event's scans.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | Slice A: the event team sets up an event with ticket types and early-bird prices, and publishes it | E06-REQ-01..08 | INV-7, INV-11, INV-13, INV-14, INV-15 | OKR-4 |
| **2** | Slice A: the event team creates promo codes for ticket types | E06-REQ-09..10 | INV-7, INV-13, INV-14, INV-15 | — |
| **3** | Slice A: the event team finds any order, sees its payments and invoice, and decides on-hold orders | E06-REQ-11..17 | INV-3, INV-7, INV-11, INV-13, INV-14, INV-15 | OKR-4 |
| **4** | Slice C: the event team assigns and removes check-in staff for an event | E06-REQ-18..24 | INV-7, INV-11, INV-13, INV-14 | OKR-4 |
| **5** | Slice C: on the day, the event team sees attendance and door speed as check-in happens | E06-REQ-25..27 | INV-7, INV-13, INV-14, INV-15 | OKR-2 (read) |

## Done when

- The event team sets up, publishes and runs an event with no direct database edits.
- Every console change writes an audit row (`INV-11`).
- A delegate cannot reach any console screen or `/api/admin/*` route.
- The event team assigns check-in staff from the console with no `grant_role` SQL, and the overview shows live attendance on event day.

## Boundaries

- Non-goal: a console for other organisers.
- Touch point: each slice waits on the records it manages — slice A on E02, B on E03, C on E05, D on E04.
- Touch point: promo code and order records and their transition rules are owned by epic-individual-registration; slice A adds admin functions and screens only.
- Touch point: `user_roles`, `has_role()`, `grant_role` and `revoke_role` are owned by epic-accounts-roles-my-tickets; slice C adds an event-team path for `checkin_staff` only.
- Touch point: check-in records and `admit_ticket` are owned by epic-check-in-attendance; slice C reads them for the overview.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, sections Capability map, Delivery sequence (step 2, slice A) (AD-7, AD-8, AD-20, AD-26, AD-28)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 4)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (event tabs incl. check-in staff, Navigation chrome: AdminShell sidebar)
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Journeys (UJ-4 steps 4–5)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-6, AD-18), section Delivery sequence (step 4, slice C)

## Notes

- Decision (2026-12-14): Slices A–D are sliced as entries when E02 is refined, each with `after` on its providing epic's story.
- Decision (2026-12-14): Slice A is three entries (event setup and publish, promo codes, orders and on-hold decisions), each after the E02 story that creates its records (entry 1 after E02 story 3 for supplier settings; entries 2 and 3 after entry 1 because they live under its event pages and event switcher); the epic stays `refined: false` until slices B–D are written.
- Decision (2026-12-14): Accepting an on-hold order is a slice A console action (`INV-3`: "until the event team decides"); refunding an on-hold order stays with E04.
- Assumption: Missing supplier invoice details (`OQ-6`) count as a blocking problem for publishing an event, so no paid order can wait on an invoice that cannot be issued.
- Assumption: The console overview with sales `StatCard`s (UX Flow 4, step 5) ships with a later slice; slice A gives the per-status order counts.
- Decision (2026-12-14): Slice C is two entries: check-in staff assignment (entry 4, after entry 1 for the event pages) and live attendance (entry 5, after E05 story 1, which creates the check-in records). E05 story 1 waits on entry 4, so the epics interleave at entry level with no cycle.
- Assumption: The event team may grant and revoke `checkin_staff` for one event through its own audited function; every other role change stays admin-only through `grant_role` (PRD UJ-4 step 4 against the PRD role table, where admin manages roles).
- Assumption: A person signs in once at `/account/sign-in` to create their account before the event team assigns them; inviting new accounts from the console is out of slice C.
- Assumption: The overview refreshes attendance every 30 seconds while open; slice C ships the overview with the attendance panel only, and the sales `StatCard`s stay with a later slice.
- Open question: what counts as a blocking problem for publishing besides an invalid early-bird window and missing supplier details (for example, no ticket type on sale, or no cover image)?
