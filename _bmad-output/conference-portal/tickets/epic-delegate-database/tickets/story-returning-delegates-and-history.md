---
id: 2
type: story
title: "Returning delegates check out with details pre-filled, and the event team sees each delegate's history"
parent: epic-delegate-database
covers: ["E07-REQ-27", "E07-REQ-28", "E07-REQ-29", "E07-REQ-30", "E07-REQ-31", "E07-REQ-32", "E07-REQ-33", "E07-REQ-34", "E07-REQ-35", "E07-REQ-36"]
okrs: ["OKR-7"]
invariants: ["INV-7", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: [1, "2.2", "3.1", "4.1", "6.1"]
refined: true
hitl: false
risk: medium
---

# Returning delegates check out with details pre-filled, and the event team sees each delegate's history

## Description

UX Flow 7 and the `OKR-7` measure: a delegate who signs in from checkout finds step 3's buyer details filled from their delegate record, while guests still check out with no account; the event team opens `/admin/delegates` to list, search and open delegates with their ticket, attendance and consent history, and reads the returning-delegate rate per event.

## Requirements

- **E07-REQ-27 — Pre-filled buyer:** WHEN a signed-in delegate opens checkout, checkout shall pre-fill the buyer name, email and phone from their delegate record.
- **E07-REQ-28 — Guest checkout unchanged:** IF the buyer is not signed in, THEN checkout shall leave the buyer details empty and require no sign-in.
- **E07-REQ-29 — Sign in from checkout:** WHEN a signed-out buyer chooses to sign in from checkout, the portal shall return them to the same checkout after sign-in.
- **E07-REQ-30 — Delegate list:** WHEN an event team user opens Delegates, the console shall list delegates with name, email, events attended and current consent.
- **E07-REQ-31 — Delegate search:** WHEN an event team user searches Delegates by name or email, the console shall list only matching delegates.
- **E07-REQ-32 — Ticket history:** WHEN an event team user opens a delegate, the console shall list each of their tickets with event, ticket type, state and check-in time.
- **E07-REQ-33 — Consent history:** WHEN an event team user opens a delegate, the console shall list every consent row with purpose, choice, wording version, source and time.
- **E07-REQ-34 — Returning delegate:** The database shall count a delegate as returning at an event when they checked in at an earlier event.
- **E07-REQ-35 (OKR-7) — Returning rate:** The console shall show, per event, returning checked-in delegates ÷ all checked-in delegates.
- **E07-REQ-36 — Delegate records for staff only:** IF a user without the event team role requests the delegate list or a delegate record, THEN the portal shall refuse it.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-13` (components), `INV-14` (accessibility), `INV-15` (SAST)
- Must not change: guest checkout with no account (E02-REQ-12, OKR-1); the buyer may still edit pre-filled values; a delegate's email cannot be changed from the portal (AD-16); `can_see_ticket()` (E01).
- Out of this story: delegate CSV export (E06), email merge or correction (E01 design), anonymisation (story 3).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-27 | Signed-in delegate with name and phone opens checkout step 3 | Buyer name, email and phone filled and editable | UI test |
| E07-REQ-28 | Signed-out visitor opens checkout | Empty buyer fields; order completes without sign-in | UI test |
| E07-REQ-29 | Signed-out buyer at step 3 presses "Sign in" and enters the code | Returns to the same checkout with the cart and hold kept, details filled | UI test |
| E07-REQ-30, E07-REQ-31 | 3 delegates; search "thandi" and a partial email | List shows name, email, events attended, consent `StatusPill`; search returns matches only; empty search shows "No delegates match" with Clear filters | UI test + Vitest |
| E07-REQ-32 | Delegate with a checked-in 2026 ticket and a void 2027 ticket | Both rows with event, type, state in words and check-in time in SAST | UI test |
| E07-REQ-33 | Delegate with checkout `given` then unsubscribe `withdrawn` | Two rows, newest first, with source checkout and unsubscribe | UI test |
| E07-REQ-34, E07-REQ-35 | 2027 event: 10 checked in, 3 of them checked in at 2026; 2 ticketed but absent | Rate 3 ÷ 10 = 30%, readable with one query | pgTAP |
| INV-13, INV-14 | Each new screen | Built from `src/ui`; axe clean; status in words, never colour alone | UI test |
| E07-REQ-36 | Delegate, check-in staff and finance call `/api/admin/delegates` | Refused (403 or Access block); event team and admin succeed | Vitest + pgTAP gate 4 |

Verify: On staging, a delegate who checked in at last year's event signs in from checkout and finds their details filled; after they check in this year, the console's returning rate counts them.

## References

- parent — _bmad-output/conference-portal/tickets/epic-delegate-database/epic-delegate-database.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 1 step 5, Flow 7)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/admin/delegates` in `AdminShell` under "People"; left navy sidebar in the website's design language)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns (Signed out redirect with return URL; No results)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-16, AD-26, AD-27), section Capability map (E07 `routes/admin/delegates.js`)

## Notes

- Seed code: E01 story 2 built `delegates`, the account link on verified email and `/api/me/profile`; E02 story 1 names delegates on tickets; E05 story 1 (`6.1`) records check-in times.
- Handoff: consent state and source come from story 1's latest-consent rule and `source` column.
- Assumption: The returning rate appears on the Delegates page with an event filter; UX does not place it.
- Assumption: OKR-7's "attended a previous one" means checked in at an earlier event on the portal; events before the portal have no check-in times and count as no attendance.
- Assumption: A legacy ticket with no named delegate counts toward its buyer's delegate record, as `can_see_ticket()` does today.
