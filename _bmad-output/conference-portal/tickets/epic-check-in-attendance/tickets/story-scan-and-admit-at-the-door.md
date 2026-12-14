---
id: 1
type: story
title: "Check-in staff scan tickets at the door and each ticket is admitted or refused, once"
parent: epic-check-in-attendance
covers: ["E05-REQ-01", "E05-REQ-02", "E05-REQ-03", "E05-REQ-04", "E05-REQ-05", "E05-REQ-06", "E05-REQ-07", "E05-REQ-08", "E05-REQ-09", "E05-REQ-10", "E05-REQ-11", "E05-REQ-12", "E05-REQ-13", "E05-REQ-14", "E05-REQ-15", "E05-REQ-16", "E05-REQ-17", "E05-REQ-18", "E05-REQ-19", "E05-REQ-20", "E05-REQ-21", "E05-REQ-22", "E05-REQ-23", "E05-REQ-24", "E05-REQ-25"]
okrs: ["OKR-2"]
invariants: ["INV-5", "INV-6", "INV-7", "INV-9", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/tickets/epic-foundation/tickets/spike-qr-scanning-on-staff-phones.md"]
after: ["1.4", "3.1", "4.4"]
refined: true
hitl: false
risk: high
---

# Check-in staff scan tickets at the door and each ticket is admitted or refused, once

## Description

The tracer path for the door (UX Flow 6): assigned check-in staff open `/checkin` on a phone, pick their event, and scan ticket QR codes, or search when a code will not scan. One `admit_ticket` call per ticket admits it or refuses it with a reason, and the device-measured decision time is stored so `OKR-2` can be read on event day.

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

## Invariants & Boundaries

- Binding invariants: `INV-5` (single admission), `INV-6` (void tickets), `INV-7` (roles in data), `INV-9` (no personal data in QR), `INV-13` (components), `INV-14` (accessibility), `INV-15` (SAST: first check-in time shown in SAST)
- Must not change: the QR payload `AFRILINK-TICKET:<uuid>` (AD-17); `has_role()` and its implications (`event_team` passes every `checkin_staff` check, AD-6); `tickets.checked_in_at`, which My Tickets reads, is still set on admission.
- Must not change: `/checkin` stays outside Cloudflare Access; staff sign in with the email code only (E01-REQ-14, AD-7).
- Layout: `CheckinShell` stays full-screen and dark with one header row and a menu `Drawer` styled like the portal sidebar; no sidebar (EXPERIENCE.md Navigation chrome).
- Out of this story: naming an unnamed ticket (story 2; here `needs_name` shows the amber "Needs a name" verdict only), offline mode (`OQ-8`), the console attendance view (4.5), staff assignment screens (4.4).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-01 | Staff user assigned to event A only, two events published | `/checkin` lists event A only | UI test |
| E05-REQ-02 | Staff for event A reads event B's tickets and check-ins | No rows | pgTAP gate 4 |
| E05-REQ-03, E05-REQ-04 | Ticket QR issued before the portal, on Android Chrome and iPhone Safari | Decoded; one `admit_ticket` call | Staging run (spike 1.4 phones) |
| E05-REQ-05 | QR reading `https://example.com`; payload with an unknown uuid | "Refused — not found"; no check-in row | UI test + pgTAP |
| E05-REQ-06, E05-REQ-07, E05-REQ-08 | Valid named ticket for event A | `admitted`; check-in row with ticket, user, device, time; green "Admit — <name>, <ticket type>" | pgTAP + UI test |
| E05-REQ-09 | Second scan of the same ticket | `already_in` with first check-in time; "Refused — already in at 08:42" (SAST) | pgTAP + UI test |
| E05-REQ-10 | Ticket with `voided_at` set | `void`; "Refused — ticket cancelled" | pgTAP + UI test |
| E05-REQ-11 | Event B ticket scanned on event A's screen | `wrong_event`; refused | pgTAP |
| E05-REQ-12 | Ticket with no delegate | `needs_name`; amber "Needs a name" verdict | pgTAP + UI test |
| E05-REQ-13 | Delegate, finance user, staff of another event call `admit_ticket` | `FORBIDDEN` each; `event_team` user admitted | pgTAP gate 5 |
| E05-REQ-14 | Two concurrent `admit_ticket` calls for one ticket | One `admitted`, one `already_in`; one check-in row | pgTAP gate 3 |
| E05-REQ-15 | Scan with `decode_to_decision_ms = 840` | Stored 840 on the scan row; event median readable with one query | pgTAP |
| E05-REQ-16, E05-REQ-17 | Admit, refuse and attention verdicts | Each shows icon, word, reason; vibration 1, 3 or 2 pulses | UI test |
| E05-REQ-18, E05-REQ-19 | Admit verdict; refuse verdict | Admit resumes after 2.5 s; refuse waits for a tap | UI test (fake timers) |
| E05-REQ-20 | Any verdict | `aria-live="assertive"` text with name and reason | UI test + axe |
| E05-REQ-21 | Scan screen open; one admission | Header shows event name, count +1, connection state | UI test |
| E05-REQ-22 | Network request fails | "Can't check — no connection"; no admission; header shows "Offline" | UI test |
| E05-REQ-23, E05-REQ-24 | Search a delegate email; choose the row | Matching event tickets listed; choosing admits through `admit_ticket` | UI test + Vitest |
| E05-REQ-25 | Event with 10 non-void tickets, 3 admitted | Stats shows 3 admitted, 10 tickets | UI test |
| INV-14 | Scan, search and stats screens | No axe violations; 64px targets | UI test + axe |

Verify: On staging, check-in staff assigned to an event scan an existing ticket QR on an Android phone and see "Admit" with the delegate's name; a second scan shows "Refused" with the first check-in time, and a void ticket is refused.

## References

- parent — _bmad-output/conference-portal/tickets/epic-check-in-attendance/epic-check-in-attendance.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 6)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Check-in app routes, Navigation chrome: CheckinShell)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-library (CheckinScanner, CheckinVerdict contracts)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#interaction-primitives (Scanning)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns (Offline `/checkin`)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#accessibility-floor
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#responsive--platform
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md (Check-in verdict, StatCard, `surface-scan`, `checkin-target`)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-6, AD-7, AD-17, AD-18, AD-22, AD-23), section Contract index (`admit_ticket` and refusal codes)
- spike — _bmad-output/conference-portal/tickets/epic-foundation/tickets/spike-qr-scanning-on-staff-phones.md

## Notes

- Unknown: Does a ticket admit once per day or once per event (`OQ-14`)? The entry carries it as `unknown`; a once-per-day answer changes E05-REQ-09 and its verification before the build starts.
- Assumption: Every submitted scan, admitted or refused, is stored with its decision time, so the `OKR-2` median covers refusals.
- Assumption: The device id is a random id the check-in app keeps in the phone's browser storage.
- Spike 1.4 must pass first: if the phones do not decode, or the venue answer to `OQ-8` needs offline check-in, this story is re-sliced before it starts.
- High-risk extra check: on staging, two staff phones scan the same ticket within one second; one shows "Admit", the other "Refused — already in", and one check-in row exists.
