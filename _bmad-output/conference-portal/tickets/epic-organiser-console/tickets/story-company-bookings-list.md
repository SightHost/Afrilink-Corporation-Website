---
id: 7
type: story
title: "The event team sees every company booking and how many of its tickets are named"
parent: epic-organiser-console
covers: ["E06-REQ-36", "E06-REQ-37", "E06-REQ-38"]
okrs: []
invariants: ["INV-7", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: [3, "5.3"]
refined: true
hitl: false
risk: low
---

# The event team sees every company booking and how many of its tickets are named

## Description

Console slice B, part 2: `/admin/bookings`, under the "Event" group of the `AdminShell` left navy sidebar, lists the selected event's company bookings with how many tickets are named, so the event team can chase bookers before the event. A booking page shows everything recorded about it, reusing the order detail from entry 3.

## Requirements

- **E06-REQ-36 — Company bookings list:** WHEN an event team user opens Company bookings, the console shall list the event's bookings with company, status, total and named-ticket count.
- **E06-REQ-37 — Booking filters:** WHEN a user filters company bookings by status or searches by company or reference, the console shall list only matching bookings.
- **E06-REQ-38 — Booking detail:** WHEN an event team user opens a company booking, the console shall show its pro-forma, payments, invoice, tickets, delegates and audit timeline.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-13`, `INV-14`, `INV-15`
- Must not change: company and ticket records (epic-company-bulk-booking); this story only reads them under RLS.
- Out of this story: naming delegates from the console; bookers name them in `/account` (epic-company-bulk-booking story 3).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-36 | Event with an awaiting-EFT booking and a paid 20-ticket booking with 15 named | Two rows; "15 of 20 named" on the paid one | UI test + pgTAP |
| E06-REQ-37 | Filter `paid`; search the company name | Only matching rows; "Clear filters" when none | UI test |
| E06-REQ-38 | Open the paid booking | Pro-forma and tax invoice `DocumentLink`s, payment, 20 tickets with delegates or "Unassigned", `AuditTimeline` | UI test |
| INV-7 | A company booker calls the admin bookings API | Refused | Vitest |

Verify: On staging, an event team user filters company bookings to paid, opens one with 20 tickets of which 15 are named, and sees "15 of 20 named" with each delegate listed.

## References

- parent — _bmad-output/conference-portal/tickets/epic-organiser-console/epic-organiser-console.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/admin/bookings`; Navigation chrome: AdminShell left navy sidebar, "Event" group, event switcher)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-16)

## Notes
