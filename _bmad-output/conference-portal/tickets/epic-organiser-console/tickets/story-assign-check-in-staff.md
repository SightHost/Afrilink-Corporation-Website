---
id: 4
type: story
title: "The event team assigns and removes check-in staff for an event"
parent: epic-organiser-console
covers: ["E06-REQ-18", "E06-REQ-19", "E06-REQ-20", "E06-REQ-21", "E06-REQ-22", "E06-REQ-23", "E06-REQ-24"]
okrs: ["OKR-4"]
invariants: ["INV-7", "INV-11", "INV-13", "INV-14"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [1]
refined: true
hitl: false
risk: medium
---

# The event team assigns and removes check-in staff for an event

## Description

Console slice C, part 1 (PRD `UJ-4` step 4): on the check-in staff tab of `/admin/events/{id}`, an event team user assigns a person who has signed in once, by email, and removes them again. Each change grants or revokes `checkin_staff` for that one event through an audited function, so door staff are set up with no `grant_role` SQL (`OKR-4`).

## Requirements

- **E06-REQ-18 — Check-in staff list:** WHEN an event team user opens an event's check-in staff tab, the console shall list the people assigned to that event.
- **E06-REQ-19 — Assign check-in staff:** WHEN an event team user assigns a person by email, the database shall grant that person `checkin_staff` for that event.
- **E06-REQ-20 — No account yet:** IF the email belongs to no portal account, THEN the console shall refuse the assignment and say the person must sign in once.
- **E06-REQ-21 — Remove check-in staff:** WHEN an event team user removes a person, the database shall revoke that person's `checkin_staff` for that event.
- **E06-REQ-22 (OKR-4) — Assignment audited:** WHEN check-in staff are assigned or removed, the database shall write an audit row.
- **E06-REQ-23 — Check-in role only:** IF an event team user grants or revokes a role other than `checkin_staff`, THEN the database shall raise `FORBIDDEN`.
- **E06-REQ-24 — Removal takes effect:** WHEN a person's assignment is removed, `has_role()` shall deny that person check-in rights for the event on the next request.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-11` (audit: role change), `INV-13` (components), `INV-14` (accessibility)
- Must not change: `user_roles`, `has_role()` and its implications, and the admin-only `grant_role` / `revoke_role` owned by epic-accounts-roles-my-tickets; only that epic's functions or one new audited function change `user_roles` (AD-6).
- Layout: the tab sits inside `AdminShell` with the navy left sidebar in the main website's design language (EXPERIENCE.md Navigation chrome); removal uses `ConfirmDialog`.
- Out of this story: inviting new accounts, and user management for other roles (a later console slice); the check-in app itself (E05).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-18 | Event with two assigned people | Tab lists both with email and assigned time; empty state names the next step when none | UI test |
| E06-REQ-19, E06-REQ-22 | Assign `sipho@…` (has signed in) | `user_roles` row `checkin_staff` for that event; one audit row | pgTAP + UI test |
| E06-REQ-20 | Assign an email with no account | Refused: "This person must sign in once at afrilinkcorp.co.za/account first."; no row | UI test + Vitest |
| E06-REQ-21, E06-REQ-22 | Remove that person after `ConfirmDialog` | Row revoked; one audit row | pgTAP + UI test |
| E06-REQ-23 | Event team user calls the function for `finance` or `admin` | `FORBIDDEN`; no change | pgTAP gate 5 |
| E06-REQ-24 | After removal, `has_role('checkin_staff', event)` as that person | false on the next request | pgTAP |
| INV-7 | Delegate or check-in staff call the assign function | `FORBIDDEN` | pgTAP gate 5 |

Verify: On staging, an event team user assigns a colleague as check-in staff for one event with no SQL; the colleague sees that event at `/checkin`, and after removal no longer does; two audit rows exist.

## References

- parent — _bmad-output/conference-portal/tickets/epic-organiser-console/epic-organiser-console.md, section Requirements
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Journeys (UJ-4 step 4)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/admin/events/{id}` check-in staff tab, Navigation chrome: AdminShell sidebar)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-6, AD-7, AD-20, AD-27)

## Notes

- Assumption: The event team may grant and revoke `checkin_staff` for one event through its own audited function; every other role change stays admin-only (see the epic's Notes).
- Assumption: A person signs in once at `/account/sign-in` before being assigned; the console does not create accounts in this slice.
