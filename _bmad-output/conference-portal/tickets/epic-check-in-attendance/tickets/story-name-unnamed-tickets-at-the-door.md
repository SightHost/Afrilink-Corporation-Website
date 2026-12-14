---
id: 2
type: story
title: "Check-in staff name an unnamed ticket at the door and admit it, and a venue rehearsal passes"
parent: epic-check-in-attendance
covers: ["E05-REQ-26", "E05-REQ-27", "E05-REQ-28", "E05-REQ-29", "E05-REQ-30"]
okrs: []
invariants: ["INV-4", "INV-7", "INV-11", "INV-13", "INV-14"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: [1, "epic-company-bulk-booking"]
refined: true
hitl: true
risk: medium
---

# Check-in staff name an unnamed ticket at the door and admit it, and a venue rehearsal passes

## Description

Completes the door flow (UX Flow 6, step 5): when a ticket shows "Needs a name", check-in staff record its delegate in a 64px-target form, the ticket is named through `assign_delegate` with its id kept, and it is admitted, so `INV-4` never blocks a paying delegate. A person then runs the check-in rehearsal on the venue network with staff phones (gate 7).

## Requirements

- **E05-REQ-26 — Name form:** WHEN `admit_ticket` refuses a ticket with `needs_name`, the check-in app shall offer a form to record the delegate.
- **E05-REQ-27 — Name at the door:** WHEN check-in staff save a delegate for an unnamed ticket, the database shall name that delegate on the ticket and keep its id.
- **E05-REQ-28 — Admit after naming:** WHEN check-in staff name a ticket at the door, the check-in app shall submit it through `admit_ticket`.
- **E05-REQ-29 — Naming audited:** WHEN check-in staff name a ticket at the door, the database shall write an audit row.
- **E05-REQ-30 — Named tickets kept:** IF check-in staff try to name a ticket that already names a delegate, THEN the database shall refuse the change.

## Invariants & Boundaries

- Binding invariants: `INV-4` (named tickets), `INV-7` (roles in data), `INV-11` (audit), `INV-13` (components), `INV-14` (accessibility)
- Must not change: `assign_delegate` and its rules, owned by epic-company-bulk-booking (AD-17); this story calls it as `checkin_staff` for unassigned tickets only.
- Must not change: `admit_ticket` refusal codes from story 1; the QR payload and ticket UUID (AD-17).
- Layout: the name form opens inside the full-screen `CheckinShell` (no sidebar, EXPERIENCE.md Navigation chrome), with 64px targets.
- Out of this story: replacing a named delegate (a booker action in epic-company-bulk-booking), offline mode (`OQ-8`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-26 | Scan an unassigned company ticket | Amber "Needs a name" with a delegate form; 64px targets | UI test + axe |
| E05-REQ-27, E05-REQ-28 | Staff save "Lerato Dlamini" for that ticket | Ticket names the delegate; same ticket id; then "Admit — Lerato Dlamini" | pgTAP + UI test |
| E05-REQ-29 | The naming above | One audit row: actor, `assign_delegate`, ticket id | pgTAP |
| E05-REQ-30 | Staff call naming on a ticket that already names a delegate | Refused; delegate unchanged | pgTAP |
| INV-7 | Staff of another event name this event's ticket | `FORBIDDEN` | pgTAP gate 5 |
| Gate 7 | Rehearsal at the venue: 2 staff phones, 30 test tickets incl. repeats, void and unnamed | Median decision under 3 s; no double admission; every refusal correct | Rehearsal record in Notes (person) |

Verify: On staging, an unnamed company ticket shows "Needs a name"; staff record the delegate and it is admitted with an audit row; the venue rehearsal record shows a median under 3 seconds and no double admission.

## References

- parent — _bmad-output/conference-portal/tickets/epic-check-in-attendance/epic-check-in-attendance.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 6, step 5)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Navigation chrome: CheckinShell)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#accessibility-floor (64px targets in `/checkin`)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md (Check-in verdict, attention)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-16, AD-17, AD-18, AD-20), section Structural seed and operations (gate 7)

## Notes

- Unknown: When staff name a ticket at the door, must they record the delegate's email as well as the name? AD-16 keys a delegate by email; UX Flow 6 shows a name only. The entry carries it as `unknown`; the answer sets the form's fields.
- Open question: Are tickets sold before the portal named by the `OQ-10` migration, or at the door (`OQ-13`)? This story's flow serves both; the answer sets how many names staff type on the day.
- Person's step: before the event, the event team and a developer run the gate 7 rehearsal on the venue network with the staff phones and record the median, any double admission, and each wrong refusal here.
- Repoint `after` from `epic-company-bulk-booking` to the exact E03 entry that ships `assign_delegate` when E03 is sliced.
