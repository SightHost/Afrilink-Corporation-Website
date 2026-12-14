---
type: epic
title: "Check-in and attendance"
parent: conference-portal
covers: ["CAP-7"]
okrs: ["OKR-2"]
invariants: ["INV-4", "INV-5", "INV-6", "INV-7", "INV-9", "INV-11", "INV-13", "INV-14", "INV-15"]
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

# Check-in and attendance

## Description

A phone-browser check-in app for check-in staff that scans QR tickets, admits or refuses each one through one atomic database call, and records attendance. Existing `AFRILINK-TICKET:<uuid>` codes keep scanning. Source: PRD Epic Map `E05`, `UJ-1` step 5; architecture AD-6, AD-17, AD-18, AD-22, AD-23.

## Outcome

Check-in staff admit delegates at a median under 3 seconds per scan with no double admissions (`OKR-2`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-2 | Median seconds from QR scan to admit decision | Manual lookup | ≤ 10 s | ≤ 3 s | ≤ 1 s, also offline | `check_ins.decode_to_decision_ms` (AD-18), read on event day | 1 |

## Invariants

- **INV-4 — Named tickets:** IF a ticket has no named delegate at check-in, THEN the check-in app shall refuse admission until staff record a name.
- **INV-5 — Single admission:** IF staff scan an already checked-in ticket, THEN the check-in app shall refuse admission and show the first check-in time.
- **INV-6 — Void tickets:** IF staff scan a void ticket, THEN the check-in app shall refuse admission.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.

## Requirements

- **E05-REQ-01 — Assigned events:** WHEN check-in staff open `/checkin`, the check-in app shall list only the events they are assigned to.
- **E05-REQ-02 — Event-scoped data:** IF a user without check-in rights for an event reads its tickets or check-ins, THEN the database shall return no rows.
- **E05-REQ-03 — Camera scan:** WHEN check-in staff open an event's scan screen, the check-in app shall open the phone camera and read QR codes.
- **E05-REQ-04 — Existing codes:** The check-in app shall read every QR code in the form `AFRILINK-TICKET:<ticket uuid>`, including codes issued before the portal.
- **E05-REQ-05 — Not a ticket:** IF a scanned code is not a ticket payload or names no ticket, THEN the check-in app shall refuse it as not found.
- **E05-REQ-06 — One admit call:** WHEN the check-in app decodes a ticket, the Worker shall call `admit_ticket` once with the ticket, event and device.
- **E05-REQ-07 — Check-in record:** WHEN `admit_ticket` admits a ticket, the database shall store a check-in with the ticket, staff user, device and time.
- **E05-REQ-08 — Admit verdict:** WHEN a ticket is admitted, the check-in app shall show "Admit" with the delegate name and ticket type.
- **E05-REQ-09 — Already in:** IF a ticket is already checked in, THEN `admit_ticket` shall refuse it and return the first check-in time.
- **E05-REQ-10 — Void ticket:** IF a ticket is void, THEN `admit_ticket` shall refuse it.
- **E05-REQ-11 — Wrong event:** IF a ticket belongs to another event, THEN `admit_ticket` shall refuse it.
- **E05-REQ-12 — No name:** IF a ticket names no delegate, THEN `admit_ticket` shall refuse it with the reason `needs_name`.
- **E05-REQ-13 — Caller check:** IF the caller lacks check-in rights for the event, THEN `admit_ticket` shall raise `FORBIDDEN`.
- **E05-REQ-14 — Concurrent scans:** IF two devices submit the same ticket at the same time, THEN `admit_ticket` shall admit it once.
- **E05-REQ-15 (OKR-2) — Decision time:** WHEN the check-in app submits a scan, the database shall store the device-measured decode-to-decision milliseconds with it.
- **E05-REQ-16 — Refusal reason:** WHEN `admit_ticket` refuses a ticket, the check-in app shall show "Refused" with the reason in words.
- **E05-REQ-17 — Not by colour alone:** The check-in app shall show each verdict with an icon, a word and its own vibration pattern.
- **E05-REQ-18 — Resume after admit:** WHEN an admit verdict shows, the check-in app shall resume scanning after 2.5 seconds or on a tap.
- **E05-REQ-19 — Hold on refusal:** WHILE a refuse or attention verdict shows, the check-in app shall resume scanning only on a tap.
- **E05-REQ-20 — Spoken verdict:** WHEN a verdict shows, the check-in app shall announce it assertively to screen readers with the name and reason.
- **E05-REQ-21 — Live count:** WHILE the scan screen is open, its header shall show the event name, admitted count and connection state.
- **E05-REQ-22 — No connection:** IF the check-in app cannot reach the Worker, THEN it shall show "Can't check — no connection" and admit no ticket.
- **E05-REQ-23 — Manual search:** WHEN check-in staff search by name, email or ticket id, the check-in app shall list the event's matching tickets.
- **E05-REQ-24 — Admit from search:** WHEN check-in staff choose a search result, the check-in app shall submit that ticket through `admit_ticket`.
- **E05-REQ-25 — Stats page:** WHEN check-in staff open the stats page, the check-in app shall show the admitted count and the event's non-void ticket count.
- **E05-REQ-26 — Name form:** WHEN `admit_ticket` refuses a ticket with `needs_name`, the check-in app shall offer a form to record the delegate.
- **E05-REQ-27 — Name at the door:** WHEN check-in staff save a delegate for an unnamed ticket, the database shall name that delegate on the ticket and keep its id.
- **E05-REQ-28 — Admit after naming:** WHEN check-in staff name a ticket at the door, the check-in app shall submit it through `admit_ticket`.
- **E05-REQ-29 — Naming audited:** WHEN check-in staff name a ticket at the door, the database shall write an audit row.
- **E05-REQ-30 — Named tickets kept:** IF check-in staff try to name a ticket that already names a delegate, THEN the database shall refuse the change.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | Check-in staff scan tickets at the door and the app admits or refuses each one, once | E05-REQ-01..25 | INV-5, INV-6, INV-7, INV-9, INV-13, INV-14, INV-15 | OKR-2 |
| **2** | Check-in staff name an unnamed ticket at the door and admit it, and a venue rehearsal passes | E05-REQ-26..30 | INV-4, INV-7, INV-11, INV-13, INV-14 | — |

## Done when

- Check-in staff admit a valid ticket in under 3 seconds; a second scan of the same ticket is refused (`INV-5`).
- A void or unnamed ticket is refused (`INV-4`, `INV-6`); an unnamed ticket is admitted once staff record its delegate.
- Two concurrent admit calls admit once (pgTAP gate 3).
- The median decode-to-decision time for an event (`OKR-2`) can be read with one query.
- A rehearsal on the venue network with staff phones passes (gate 7).

## Boundaries

- Non-goal: badge printing.
- Non-goal: an offline check-in mode; online is the baseline (AD-18) unless the `OQ-8` answer from spike 1.4 adds one.
- Touch point: console slice C (check-in staff assignment, live attendance); owner: epic-organiser-console (entries 4.4, 4.5).
- Touch point: `assign_delegate` is owned by epic-company-bulk-booking (AD-17); story 2 calls it for unnamed tickets.
- Touch point: named tickets and `tickets.voided_at` are written by epic-individual-registration (3.1) and epic-accounts-roles-my-tickets.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, sections Epic map (E05), Journeys (UJ-1 step 5, UJ-4 steps 4–5), Invariants, Deferred decisions and risks (OQ-8, OQ-13, OQ-14)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-6, AD-7, AD-17, AD-18, AD-22, AD-23), sections Contract index, Structural seed and operations (gates 3, 7)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 6)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- spike — _bmad-output/conference-portal/tickets/epic-foundation/tickets/spike-qr-scanning-on-staff-phones.md

## Notes

- Decision (2026-12-14): No `prd-epic` is needed; the PRD invariants, AD-17 and AD-18 and UX Flow 6 settle E05's behaviour except the open questions below.
- Decision (2026-12-14): Sliced into 2 stories in one code lane (`admit_ticket`, `/api/checkin`, the check-in app): story 1 is the tracer path and waits on named tickets (3.1), the QR spike (1.4) and check-in staff assignment (4.4); story 2 waits on story 1 and on `assign_delegate` from epic-company-bulk-booking.
- Decision (2026-12-14): Manual search and the stats page sit in story 1, because search is the scan failure path in Flow 6 and both read the same event-scoped data.
- Decision (2026-12-14): The venue rehearsal (gate 7) is a person's step in story 2, the last story; it rehearses the whole door flow including naming.
- Source conflict: EXPERIENCE.md Information architecture puts `CheckinShell` "behind Cloudflare Access" and Flow 6 step 1 has staff sign in "through Cloudflare Access"; AD-7 and the built E01-REQ-14 keep `/checkin` outside Access. E05 stories follow E01-REQ-14 (Supabase email-code sign-in only); EXPERIENCE.md needs Sally's correction.
- Open question: Must check-in work with no connection (`OQ-8`)? Spike 1.4 records the event team's answer; a yes adds an offline story replaying scans through `admit_ticket` (AD-18) and re-slices this epic. Owner: event team.
- Open question: Does a ticket admit once per day or once per event (`OQ-14`)? Story 1 follows `INV-5` as written (once per ticket) and carries this as `unknown`; a once-per-day answer changes E05-REQ-09. Owner: event team.
- Open question: When check-in staff name an unnamed ticket at the door, must they record the delegate's email as well as the name? A delegate is keyed by email (AD-16); Flow 6 shows a name only. Story 2 carries this as `unknown`. Owner: event team, with Sally.
- Open question: Are tickets sold before the portal named by the `OQ-10` migration, or by check-in staff at the door (`OQ-13`)? Either way story 2's naming flow serves them; the answer sets how many names staff type on the day. Owner: E01/E05 with the event team, before E05 ships.
- Assumption: Every submitted scan, admitted or refused, is stored with its decode-to-decision time, so the `OKR-2` median covers refusals.
- Assumption: The device id passed to `admit_ticket` is a random id the check-in app keeps in the phone's browser storage.
- Assumption: The stats page shows two counts only (admitted, non-void tickets); richer figures live on the console overview (slice C).
