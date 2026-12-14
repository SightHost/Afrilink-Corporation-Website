---
id: 1
type: story
title: "The event team sets up an event with ticket types and early-bird prices, and publishes it"
parent: epic-organiser-console
covers: ["E06-REQ-01", "E06-REQ-02", "E06-REQ-03", "E06-REQ-04", "E06-REQ-05", "E06-REQ-06", "E06-REQ-07", "E06-REQ-08"]
okrs: ["OKR-4"]
invariants: ["INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: ["2.1", "3.3"]
refined: true
hitl: false
risk: medium
---

# The event team sets up an event with ticket types and early-bird prices, and publishes it

## Description

Console slice A, part 1: an event team user creates a draft event in `/admin/events`, adds ticket types with full price, capacity, sales window and an optional early-bird window and price, and publishes the event once the console shows no blocking problem. This replaces setting up events in the Supabase dashboard (`OKR-4`).

## Requirements

- **E06-REQ-01 — Draft event:** WHEN an event team user saves a new event, the console shall store it as a draft.
- **E06-REQ-02 — Cover image:** WHEN an event team user uploads a cover image, the portal shall store it compressed to 300 KB or less.
- **E06-REQ-03 — Ticket type:** WHEN an event team user saves a ticket type, the console shall store its full price, capacity and sales window.
- **E06-REQ-04 — Early-bird window:** WHERE a ticket type has an early-bird price, the console shall require an early-bird window for it.
- **E06-REQ-05 — Window inside sales:** IF an early-bird window falls outside its ticket type's sales window, THEN the console shall refuse it.
- **E06-REQ-06 — Publish:** WHEN an event team user confirms "Publish event", the database shall set the event published.
- **E06-REQ-07 — Publish blocked:** IF a draft event has a blocking problem, THEN the console shall refuse to publish and list each problem.
- **E06-REQ-08 (OKR-4) — Audited changes:** Every console change shall go through a database function that writes an audit row.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-11` (audit), `INV-13` (components), `INV-14` (accessibility), `INV-15` (SAST)
- Must not change: the public `/api/events` response shape (AD-23); existing event and ticket type `bigint` ids.
- Out of this story: archive fields (E08), check-in staff assignment (slice C).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-01 | Save a new event | Event stored as draft; not on `/events` | Vitest + UI test |
| E06-REQ-02 | Upload a 2 MB JPEG | Stored image ≤ 300 KB | Vitest |
| E06-REQ-03, INV-15 | Sales window 1 Feb 09:00 SAST | Stored 07:00 UTC; shown 09:00 SAST | pgTAP + UI test |
| E06-REQ-04, E06-REQ-05 | Early-bird price with no window; window ending after the sales window | Both refused with a field error | UI test |
| E06-REQ-06 | Publish a valid draft | Event published; listed on `/events` | Staging run |
| E06-REQ-07 | Publish with an invalid window and missing supplier details | Refused; `ConfirmDialog` lists both problems | UI test |
| E06-REQ-08 | Each save and publish | One audit row each; no `source = 'sql'` rows | pgTAP |
| INV-7 | Delegate calls the event functions | `FORBIDDEN` | pgTAP gate 5 |

Verify: On staging, an event team user creates an event with two ticket types, one with an early-bird window, publishes it, and it appears on `/events` with an audit row per change and no SQL edits.

## References

- parent — _bmad-output/conference-portal/tickets/epic-organiser-console/epic-organiser-console.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 4, steps 1, 2 and 4)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#date-and-time-components
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-7, AD-8, AD-20, AD-27, AD-28)

## Notes

- Assumption: Missing supplier invoice details (`OQ-6`) are a blocking problem for publishing. The supplier settings come from E02 story 3, hence its `after`.
- Open question: which other problems block publishing (for example, no ticket type on sale, or no cover image)?
