---
id: 6
type: story
title: "Every page builds from one shared component library"
parent: epic-foundation
covers: ["F0-REQ-14", "F0-REQ-15", "F0-REQ-16", "F0-REQ-17", "F0-REQ-18"]
okrs: []
invariants: ["INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [5]
refined: true
hitl: false
risk: medium
---

# Every page builds from one shared component library

## Description

`src/ui` ships the core components on React Aria with the brand tokens and contrast fixes, the corporate pages move onto it, and the account, console and check-in shells answer deep links.

## Requirements

- **F0-REQ-14 — Shared components:** Every page shall import buttons, form fields, modals, card shells and date fields only from `src/ui`.
- **F0-REQ-15 — UI guard:** IF a page renders a raw button, input, select or textarea outside `src/ui`, THEN CI shall fail the build.
- **F0-REQ-16 — Contrast:** Every `src/ui` component shall meet WCAG 2.2 AA contrast, with navy labels on orange buttons.
- **F0-REQ-17 — SAST dates:** `src/ui` date and time components shall show and accept times in SAST.
- **F0-REQ-18 — App shells:** WHEN a visitor opens a deep link under `/account`, `/admin` or `/checkin`, the Worker shall serve that app's shell.

## Invariants & Boundaries

- Binding invariants: `INV-13` (universal components), `INV-14` (accessibility), `INV-15` (South African time)
- Must not change: corporate page content and routes; only the contrast fixes alter appearance.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| F0-REQ-15 | A page file with `<button>` | CI fails naming the file | Guard script test |
| F0-REQ-16 | Primary button on orange | Contrast ≥ 4.5:1 (navy label) | axe check in CI |
| F0-REQ-17 | DatePicker on a device set to UTC | Shows and edits SAST, labelled SAST | Component test |
| F0-REQ-18 | GET `/admin/events/123` | Console shell HTML, status 200 | Vitest |

Verify: Every corporate page renders with `src/ui` components, a raw `<button>` in a page fails CI, and `/account/x`, `/admin/x` and `/checkin/x` each load their shell.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-library
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#date-and-time-components
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#accessibility-floor
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#existing-ui-audit
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-21, AD-22)

## Notes

- Assumption: Winston's 12 core components are the F0 minimum; Sally's full inventory lands with the epics that need each component.
- Open question: Money display format (R 4 500,00 or R4,500.00) is Afrilink finance's call; F0 uses en-ZA until answered.
- Story 5 left a 'guards' npm script run by .github/workflows/ci.yml (job guards); add the src/ui raw-element guard (scripts/check-ui-guard.mjs) to that script.
