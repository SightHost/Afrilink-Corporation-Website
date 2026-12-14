---
type: epic
title: "Check-in and attendance"
parent: conference-portal
covers: ["CAP-7"]
okrs: ["OKR-2"]
invariants: ["INV-4", "INV-5", "INV-6", "INV-7", "INV-9", "INV-14"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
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

A phone-browser check-in app for check-in staff that scans QR tickets, admits or refuses each one, and records attendance. Existing `AFRILINK-TICKET:<uuid>` codes keep scanning. Source: PRD Epic Map `E05`.

## Outcome

Check-in staff admit delegates at a median under 3 seconds per scan with no double admissions (`OKR-2`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-2 | Median seconds from QR scan to admit decision | Manual lookup | ≤ 10 s | ≤ 3 s | ≤ 1 s, also offline | Check-in scan and decision times, event day | E05 |

## Invariants

- **INV-4 — Named tickets:** IF a ticket has no named delegate at check-in, THEN the check-in app shall refuse admission until staff record a name.
- **INV-5 — Single admission:** IF staff scan an already checked-in ticket, THEN the check-in app shall refuse admission and show the first check-in time.
- **INV-6 — Void tickets:** IF staff scan a void ticket, THEN the check-in app shall refuse admission.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.

## Done when

- Check-in staff admit a valid ticket in under 3 seconds; a second scan of the same ticket is refused (`INV-5`).
- A void or unnamed ticket is refused (`INV-4`, `INV-6`).
- Two concurrent admit calls admit once (pgTAP gate 3).
- A rehearsal on the venue network with staff phones passes (gate 7).

## Boundaries

- Non-goal: badge printing.
- Touch point: console slice C (staff assignment, live attendance); owner: epic-organiser-console.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map

## Notes

- Open question: Must check-in work with no connection (`OQ-8`)? Owner: event team.
- Open question: One admission per day or per event (`OQ-14`)? Owner: event team.
