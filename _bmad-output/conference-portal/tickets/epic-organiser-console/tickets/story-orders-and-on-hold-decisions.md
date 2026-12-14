---
id: 3
type: story
title: "The event team finds any order, sees its payments and invoice, and decides on-hold orders"
parent: epic-organiser-console
covers: ["E06-REQ-11", "E06-REQ-12", "E06-REQ-13", "E06-REQ-14", "E06-REQ-15", "E06-REQ-16", "E06-REQ-17"]
okrs: ["OKR-4"]
invariants: ["INV-3", "INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [1, "3.4"]
refined: true
hitl: false
risk: high
---

# The event team finds any order, sees its payments and invoice, and decides on-hold orders

## Description

Console slice A, part 3: `/admin/orders` lists an event's orders with per-status counts, filters and search, and an order page shows everything recorded about it. An event team user accepts an on-hold order with a reason, which marks it paid and issues its tickets, so `INV-3` decisions need no database edits.

## Requirements

- **E06-REQ-11 — Orders list:** WHEN an event team user opens Orders, the console shall list the event's orders with status, buyer, total and created time.
- **E06-REQ-12 — Status counts:** The orders list shall show the number of orders in each status for the selected event.
- **E06-REQ-13 — Order filters:** WHEN a user filters by status or searches by reference, name or email, the console shall list only matching orders.
- **E06-REQ-14 — Order detail:** WHEN an event team user opens an order, the console shall show its lines, delegates, tickets, payments, notices and invoice.
- **E06-REQ-15 — Accept on-hold order:** WHEN an event team user accepts an on-hold order with a reason, the database shall set the order paid.
- **E06-REQ-16 — Tickets on acceptance:** WHEN an on-hold order is accepted, the database shall issue one ticket per named delegate.
- **E06-REQ-17 — Reason required:** IF an event team user accepts an on-hold order without a reason, THEN the console shall refuse the action.

## Invariants & Boundaries

- Binding invariants: `INV-3` (capacity hold), `INV-7` (roles in data), `INV-11` (audit), `INV-13`, `INV-14`, `INV-15`
- Must not change: `apply_payment` and the order transition rules owned by E02; acceptance adds one transition (`on_hold → paid`) through its own audited function.
- Out of this story: refunding an on-hold order (E04), EFT matching and company bookings (slice B).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-11, E06-REQ-12 | Event with paid, pending, expired and on-hold orders | List shows each order; counts per status match | UI test + pgTAP |
| E06-REQ-13 | Search a buyer email; filter `on_hold` | Only matching rows; "No orders match these filters." when none | UI test |
| E06-REQ-14 | Open a paid order | Lines, delegates, tickets, payment with fee, notices and invoice `DocumentLink` shown | UI test |
| E06-REQ-15, E06-REQ-16 | Accept an on-hold order with reason "Venue added seats" | Order paid; tickets issued; ticket emails queued; audit row with the reason | pgTAP |
| E06-REQ-17 | Accept with an empty reason | Refused; order stays on hold | UI test + pgTAP |
| INV-7 | Delegate calls the accept function | `FORBIDDEN` | pgTAP gate 5 |

Verify: On staging, an event team user finds a paid order by buyer email, opens its invoice, and accepts an on-hold order with a reason; its delegates receive tickets and an audit row records the decision.

## References

- parent — _bmad-output/conference-portal/tickets/epic-organiser-console/epic-organiser-console.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions, Status, Copyable values)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-9, AD-19, AD-20, AD-27)

## Notes

- Decision (2026-12-14): Accepting an on-hold order issues tickets beyond capacity by an event team decision, which the PRD counter-metric "oversold seats" allows.
- High-risk extra check: accept the same on-hold order from two browsers at once and confirm one set of tickets is issued.
