---
type: epic
title: "Foundation: the shared base every epic builds on"
parent: conference-portal
covers: []
okrs: []
invariants: ["INV-1", "INV-7", "INV-8", "INV-11", "INV-13", "INV-14", "INV-15", "INV-16"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
companions:
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
  - _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
after: []
refined: true
risk: high
---

# Foundation: the shared base every epic builds on

## Description

Four time-boxed spikes prove the risky platform paths (sign-in on Workers, PayFast ITN, PDF invoices in a Worker, QR scanning on phones). The existing site and checkout then move onto the structure every epic builds on: migrations, two environments on Supabase Free, the Hono API, the email outbox, the audit log, the shared component library, app shells, CI and nightly backups. Source: PRD Epic Map `F0`; architecture spine Delivery sequence S1–S4 and F0.

## Outcome

Builders of every later epic start from a deployed, tested, backed-up base, and today's site and checkout keep working throughout.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | No OKR moved directly; F0 unblocks every OKR | — | — | — | — | — | — |

## Invariants

- **INV-1 — Hosting:** The portal shall run on Cloudflare Workers with Supabase as its only system of record.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-8 — Secrets stay server-side:** The browser shall never receive the Supabase secret key, the PayFast passphrase or the Resend API key.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.

## Requirements

- **F0-REQ-01 — Migrations baseline:** The repository shall hold the database schema as forward-only Supabase CLI migrations, starting from today's `events-schema.sql`.
- **F0-REQ-02 — Two environments:** The Worker shall deploy to separate staging and production environments, each bound to its own Supabase Free project.
- **F0-REQ-03 — New keys only:** The Worker shall read only the Supabase publishable and secret keys, never the legacy `anon` or `service_role` keys.
- **F0-REQ-04 — Missing secret:** IF a required Worker secret is missing, THEN the deploy shall fail.
- **F0-REQ-05 — Routes preserved:** WHEN the API runs on Hono, every existing `/api` path shall return the same responses as before the refactor.
- **F0-REQ-06 — Error envelope:** IF an API request fails, THEN the Worker shall return `{error:{code,message}}` with a stable upper-case code.
- **F0-REQ-07 — Secret key confinement:** IF a module outside the AD-3 list imports `systemClient`, THEN CI shall fail the build.
- **F0-REQ-08 — Outbox queueing:** WHEN a portal function makes an email due, the function shall insert an outbox row in the same transaction.
- **F0-REQ-09 — Outbox drain:** The Worker shall drain the outbox every minute and retry a failed send up to 8 times.
- **F0-REQ-10 — Stale outbox warning:** IF an outbox row stays pending longer than 15 minutes, THEN the console shall show a warning.
- **F0-REQ-11 — Ticket email on outbox:** The portal shall send the ticket email through the outbox.
- **F0-REQ-12 — Audit row:** Every state-changing database function shall write an audit row in the same transaction.
- **F0-REQ-13 — Manual edit detection:** IF a protected table changes outside a portal function, THEN the database shall record a manual-edit audit row.
- **F0-REQ-14 — Shared components:** Every page shall import buttons, form fields, modals, card shells and date fields only from `src/ui`.
- **F0-REQ-15 — UI guard:** IF a page renders a raw button, input, select or textarea outside `src/ui`, THEN CI shall fail the build.
- **F0-REQ-16 — Contrast:** Every `src/ui` component shall meet WCAG 2.2 AA contrast, with navy labels on orange buttons.
- **F0-REQ-17 — SAST dates:** `src/ui` date and time components shall show and accept times in SAST and emit UTC-convertible ISO values.
- **F0-REQ-18 — App shells:** WHEN a visitor opens a deep link under `/account`, `/admin` or `/checkin`, the Worker shall serve that app's shell.
- **F0-REQ-19 — Pull request checks:** WHEN a pull request opens, CI shall run oxlint, Worker tests, pgTAP tests and both import guards.
- **F0-REQ-20 — Staging deploy:** WHEN `main` changes, CI shall deploy staging and apply pending migrations to staging.
- **F0-REQ-21 — Production approval:** CI shall deploy production and apply production migrations only after a manual approval.
- **F0-REQ-22 — Signed links:** IF a signed document or unsubscribe link fails HMAC verification or has expired, THEN the Worker shall refuse it.
- **F0-REQ-23 — Nightly backup:** Every night, the backup job shall write an encrypted dump of the database and documents bucket to Cloudflare R2.
- **F0-REQ-24 — Backup failure:** IF the backup job fails, THEN GitHub Actions shall mark the run failed and notify the repository owner.
- **F0-REQ-25 — Backup retention:** The backup store shall keep nightly copies 30 days and each post-event copy 5 years.
- **F0-REQ-26 — Heartbeat:** The outbox drain shall write a heartbeat row on every run.
- **F0-REQ-27 — Heartbeat warning:** IF the latest heartbeat is older than 1 hour, THEN the console shall show a warning.
- **F0-REQ-28 — Restore drill:** WHEN the restore job runs, it shall restore the latest backup into a local stack and run the pgTAP suite.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | Spike S1: sign-in and RLS on Workers with Supabase Free | — | INV-7, INV-8 | — |
| **2** | Spike S2: PayFast sandbox ITN and refunds | — | INV-8 | — |
| **3** | Spike S3: tax invoice PDF in a Worker | — | INV-16 | — |
| **4** | Spike S4: QR scanning on staff phones | — | — | — |
| **5** | Today's site and checkout run on the new structure in staging and production | F0-REQ-01..07, F0-REQ-19..21 | INV-1, INV-8 | — |
| **6** | Every page builds from one shared component library, with app shells | F0-REQ-14..18 | INV-13, INV-14, INV-15 | — |
| **7** | Emails queue through the outbox and every change is audited | F0-REQ-08..13, F0-REQ-22, F0-REQ-26, F0-REQ-27 | INV-11 | — |
| **8** | Nightly encrypted backups restore cleanly | F0-REQ-23..25, F0-REQ-28 | INV-16 | — |

## Done when

- Spikes S1–S4 each end with a written yes/no, recorded in the spike file's Notes.
- Today's site and checkout pass a sandbox purchase on staging and serve unchanged pages in production.
- A pull request with a raw `<button>` outside `src/ui` fails CI.
- A ticket email reaches the inbox through the outbox, and its audit row exists.
- The restore job restores the latest backup and the pgTAP suite passes.

## Boundaries

- Non-goal: new business features; F0 moves existing behaviour and adds enablers only.
- Non-goal: Supabase Pro features (backups, PITR); AD-28 covers the Free plan.
- Touch point: role model and auth middleware are seeded here and owned by epic-accounts-roles-my-tickets.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map (F0)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, sections Delivery sequence, Structural seed and operations (AD-3, AD-14, AD-20..AD-25, AD-28)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-library

## Notes

- Decision (2026-12-14): Spikes S1–S4 are the first four entries of this epic; each blocks the stories that build on it.
- Decision (2026-12-14): The F0 Requirements are derived from the PRD F0 entry and the architecture spine; no `prd-epic` is needed because the spine settles F0's behaviour.
- Assumption: `F0-REQ-xx` IDs are local to this epic because F0 owns no PRD capability.
