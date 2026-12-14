---
type: epic
title: "Event archive"
parent: conference-portal
covers: ["CAP-10"]
okrs: []
invariants: ["INV-13", "INV-14"]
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

# Event archive

## Description

Archive entries for past events (summary, photos, highlights), published by the event team from the console and shown in the past-events section of the main website. Builds on today's past-event gallery. Source: PRD Epic Map `E08`.

## Outcome

Website visitors see each past Afrilink event's summary, photos and highlights.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | No OKR moved directly | — | — | — | — | — | — |

## Invariants

- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.

## Done when

- After an event, the event team publishes its archive entry from the console and visitors see it on the main website.
- Archive photos are 300 KB or less and served with long cache headers (AD-28).

## Boundaries

- Non-goal: video hosting.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Capability map
