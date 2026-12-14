---
id: 5
type: story
title: "On the day, the event team sees attendance and door speed as check-in happens"
parent: epic-organiser-console
covers: ["E06-REQ-25", "E06-REQ-26", "E06-REQ-27"]
okrs: ["OKR-2"]
invariants: ["INV-7", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [1, "6.1"]
refined: true
hitl: false
risk: low
---

# On the day, the event team sees attendance and door speed as check-in happens

## Description

Console slice C, part 2 (PRD `UJ-4` step 5, UX Flow 4 step 6): the `/admin` overview shows the selected event's admitted count against its non-void tickets as a `StatCard` meter, plus the median scan-to-decision time, refreshing while open. The event team watches the door and reads `OKR-2` on event day without SQL.

## Requirements

- **E06-REQ-25 — Live attendance:** WHEN an event team user opens the console overview, the console shall show the event's admitted count against its non-void tickets.
- **E06-REQ-26 — Attendance refresh:** WHILE the overview is open, the console shall refresh the attendance figures without a page reload.
- **E06-REQ-27 (OKR-2) — Door speed:** The console overview shall show the median decode-to-decision time of the event's scans.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data: check-in records readable by event team, not delegates), `INV-13` (components), `INV-14` (accessibility: the meter carries its numbers in text), `INV-15` (SAST: last-refreshed time)
- Must not change: check-in records and `admit_ticket`, owned by epic-check-in-attendance; this story reads them only.
- Layout: the overview sits inside `AdminShell` with the navy left sidebar and its event switcher (EXPERIENCE.md Navigation chrome).
- Out of this story: the sales `StatCard`s (tickets sold, revenue, company bookings) from Flow 4 step 5, which stay with a later slice.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-25 | Event with 200 non-void tickets, 57 check-ins, 3 void tickets | `StatCard` "57 of 200 in" with meter; void tickets not counted | UI test + pgTAP |
| E06-REQ-26 | Overview open; one more admission | Count reads 58 within 30 s, no reload; "Updated 08:43" in SAST | UI test (fake timers) |
| E06-REQ-27 | Scans with decision times 600, 900, 2,400 ms | Median "0.9 s", equal to the one-query `OKR-2` read | pgTAP + UI test |
| INV-7 | Delegate or finance user reads the attendance function | `FORBIDDEN` or no rows | pgTAP gate 4 |
| Empty | Event with no check-ins yet | "No one checked in yet." with the ticket count | UI test |

Verify: On staging, with the overview open, a check-in staff scan raises the admitted count within 30 seconds without a reload, and the median decision time matches the one-query `OKR-2` read.

## References

- parent — _bmad-output/conference-portal/tickets/epic-organiser-console/epic-organiser-console.md, section Requirements
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Journeys (UJ-4 step 5)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 4, step 6)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/admin` overview, Navigation chrome: AdminShell sidebar and event switcher)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md (StatCard)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-18), section Design paradigm and boundaries (Telemetry hooks, OKR-2)

## Notes

- Assumption: The overview refreshes every 30 seconds while open (see the epic's Notes).
