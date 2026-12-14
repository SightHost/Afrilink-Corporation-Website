---
id: 5
type: story
title: "Today's site and checkout run on the new structure in staging and production"
parent: epic-foundation
covers: ["F0-REQ-01", "F0-REQ-02", "F0-REQ-03", "F0-REQ-04", "F0-REQ-05", "F0-REQ-06", "F0-REQ-07", "F0-REQ-19", "F0-REQ-20", "F0-REQ-21"]
okrs: []
invariants: ["INV-1", "INV-8"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [1]
refined: true
hitl: true
risk: high
---

# Today's site and checkout run on the new structure in staging and production

## Description

Today's schema, Worker and deploy move onto migrations, Hono, two Supabase Free environments and CI, with no visible change to visitors. A person creates the production Supabase project, sets Worker and GitHub secrets, and approves the first production deploy.

## Requirements

- **F0-REQ-01 — Migrations baseline:** The repository shall hold the schema as forward-only Supabase CLI migrations, starting from today's `events-schema.sql`.
- **F0-REQ-02 — Two environments:** The Worker shall deploy to staging and production, each bound to its own Supabase Free project.
- **F0-REQ-03 — New keys only:** The Worker shall read only the Supabase publishable and secret keys.
- **F0-REQ-04 — Missing secret:** IF a required Worker secret is missing, THEN the deploy shall fail.
- **F0-REQ-05 — Routes preserved:** WHEN the API runs on Hono, every existing `/api` path shall return the same responses as before.
- **F0-REQ-06 — Error envelope:** IF an API request fails, THEN the Worker shall return `{error:{code,message}}` with a stable upper-case code.
- **F0-REQ-07 — Secret key confinement:** IF a module outside the AD-3 list imports `systemClient`, THEN CI shall fail the build.
- **F0-REQ-19 — Pull request checks:** WHEN a pull request opens, CI shall run oxlint, Worker tests, pgTAP tests and both import guards.
- **F0-REQ-20 — Staging deploy:** WHEN `main` changes, CI shall deploy staging and apply pending migrations to staging.
- **F0-REQ-21 — Production approval:** CI shall deploy production only after a person approves the run.

## Invariants & Boundaries

- Binding invariants: `INV-1` (hosting), `INV-8` (secrets stay server-side)
- Must not change: today's page routes, `/api` responses, QR payload `AFRILINK-TICKET:<uuid>`, ticket and order UUID links, the GitHub Pages preview workflow.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| F0-REQ-01 | `supabase db reset` on a fresh local stack in CI | Schema equals today's `events-schema.sql` objects | pgTAP schema test |
| F0-REQ-03, F0-REQ-04 | Deploy with the secret key unset | Deploy fails naming the missing secret | CI run |
| F0-REQ-05 | Each existing `/api` route called before and after | Same status and body shape | Vitest Workers-pool snapshot tests |
| F0-REQ-06 | Unknown order id | `{error:{code:"NOT_FOUND",message}}` | Vitest |
| F0-REQ-07 | A route imports `systemClient` | CI fails on the import guard | Guard script test |
| F0-REQ-20, F0-REQ-21 | Merge to `main` | Staging deploys; production waits for approval | GitHub Actions run |

Verify: A sandbox purchase on staging issues a ticket and email exactly as today, and production pages render unchanged.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md, section Requirements
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-1, AD-3, AD-23, AD-24, AD-25, AD-28), section Structural seed and operations

## Notes

- Assumption: Pages and preview stay on GitHub Pages; only the Worker deploy moves into the new CI workflow.
- High-risk extra check: compare the production page list before and after the first production deploy.
