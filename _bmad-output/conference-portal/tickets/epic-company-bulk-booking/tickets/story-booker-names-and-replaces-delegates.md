---
id: 3
type: story
title: "The booker names, uploads and replaces delegates, and each delegate gets their own ticket"
parent: epic-company-bulk-booking
covers: ["E03-REQ-05", "E03-REQ-32", "E03-REQ-33", "E03-REQ-34", "E03-REQ-35", "E03-REQ-36", "E03-REQ-37", "E03-REQ-38", "E03-REQ-39", "E03-REQ-40", "E03-REQ-41", "E03-REQ-42", "E03-REQ-43", "E03-REQ-44"]
okrs: []
invariants: ["INV-7", "INV-11", "INV-13", "INV-14"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: [2]
refined: true
hitl: false
risk: high
---

# The booker names, uploads and replaces delegates, and each delegate gets their own ticket

## Description

On a paid booking at `/account/company/bookings/{id}`, the booker names delegates on selected unassigned tickets in a `Drawer`, or uploads names as CSV; `assign_delegate` (AD-17) finds or creates each delegate by email and queues their ticket email. Replacing a delegate voids the old ticket and issues a new one with a new UUID. The `can_see_ticket()` helper gains its company-booker clause, which the E01 migration left for E03.

## Requirements

- **E03-REQ-05 — Booker sees company tickets:** The `can_see_ticket()` helper shall let a company booker see every ticket on their company's orders.
- **E03-REQ-32 — Name a delegate:** WHEN a booker names a delegate on an unassigned ticket, `assign_delegate` shall link the found-or-created delegate and keep the ticket's UUID.
- **E03-REQ-33 — Name several:** WHEN a booker names delegates on several selected unassigned tickets, the portal shall name one delegate on each selected ticket.
- **E03-REQ-34 — Name upload:** WHEN a booker uploads a CSV of delegate names and emails, the portal shall name one delegate per row on unassigned tickets.
- **E03-REQ-35 — Bad upload row:** IF an uploaded row lacks a valid name or email, THEN the portal shall name no delegate from that file and list the row.
- **E03-REQ-36 — Upload too long:** IF an upload has more rows than the booking's unassigned tickets, THEN the portal shall refuse the file.
- **E03-REQ-37 — Ticket email:** WHEN `assign_delegate` names a delegate, the database shall queue that delegate's ticket email through the outbox.
- **E03-REQ-38 — Replace a delegate:** WHEN a booker replaces a ticket's delegate, the database shall void the old ticket and issue a new ticket with a new UUID.
- **E03-REQ-39 — Replace confirmation:** WHEN a booker starts a replacement, the portal shall ask the booker to confirm that the old ticket stops working.
- **E03-REQ-40 — Assignment audited:** WHEN `assign_delegate` names or replaces a delegate, the database shall write an audit row.
- **E03-REQ-41 — Event started:** IF the event has started, THEN the database shall refuse a replacement.
- **E03-REQ-42 — Used or void ticket:** IF a ticket is checked in or void, THEN the database shall refuse to replace its delegate.
- **E03-REQ-43 — Assignment callers:** IF a caller other than the company's booker, the event team or the event's check-in staff calls `assign_delegate`, THEN it shall raise `FORBIDDEN`.
- **E03-REQ-44 — Replaced ticket shown void:** WHEN a ticket is voided by replacement, its ticket page shall show the ticket as void.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-11` (audit), `INV-13` (universal components), `INV-14` (accessibility)
- Must not change: the QR payload `AFRILINK-TICKET:<uuid>` and the rule that a ticket UUID never changes owner (AD-17, `INV-9`); delegate identity by lower-cased, trimmed email (AD-16); E02's use of `assign_delegate` at checkout.
- Must not change: availability, because a replacement voids one ticket and issues one (AD-19).
- Out of this story: naming at the door (epic-check-in-attendance), refunds of company tickets (epic-refund-requests).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-05 | Booker of company A lists tickets; booker of company B tries the same tickets | A sees all 20; B sees none | pgTAP gate 4 |
| E03-REQ-32, E03-REQ-37, E03-REQ-40 | Name "sam@mine.co.za" on an unassigned ticket | Same UUID now names Sam; one ticket email outbox row; audit row | pgTAP |
| E03-REQ-33 | Select 5 rows and fill `DelegateFields` in the `Drawer` | 5 rows turn "Assigned" | UI test |
| E03-REQ-34 | Upload a 15-row CSV | 15 delegates named on unassigned tickets of the listed types | Vitest + UI test |
| E03-REQ-35 | Upload with one row missing an email | No delegate named; the row listed with its problem | Vitest |
| E03-REQ-36 | 21 rows for 20 unassigned tickets | File refused | Vitest |
| E03-REQ-38, E03-REQ-39, E03-REQ-44 | Replace Sam with Lerato after confirming | `ConfirmDialog` "Replace Sam Ndlovu? Sam's ticket stops working…"; old ticket void and its page shows void; new UUID names Lerato; Lerato gets a ticket email; availability unchanged | pgTAP + UI test |
| E03-REQ-41 | Replace after the event start time | Refused | pgTAP |
| E03-REQ-42 | Replace a checked-in ticket and a void ticket | Refused both | pgTAP |
| E03-REQ-43 | A delegate and a booker of another company call `assign_delegate` | `FORBIDDEN` | pgTAP gate 5 |

Verify: On staging, a booker names 20 delegates (5 by hand, 15 by upload) and each receives a ticket email; replacing one voids the old ticket, issues a new UUID, and writes an audit row.

## References

- parent — _bmad-output/conference-portal/tickets/epic-company-bulk-booking/epic-company-bulk-booking.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 2, steps 5-6 and the replacement failure)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Company booker routes; left navy sidebar with the "Company" group)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions, Status)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-16, AD-17, AD-19, AD-20, AD-27), section Contract index (Company functions and `assign_delegate`)

## Notes

- Assumption: CSV columns are first name, last name, email and ticket type (epic Notes).
- Open question: does the replaced delegate get a "ticket cancelled" email (epic Notes)?
- Note: the E01 migration `supabase/migrations/20261215010000_e01_delegates.sql` marks where the company-booker clause of `can_see_ticket()` goes.
- High-risk extra check: replace the same ticket from two browsers at once; confirm one new ticket is issued and the other call is refused.
