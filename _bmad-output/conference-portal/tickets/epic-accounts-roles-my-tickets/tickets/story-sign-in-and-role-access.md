---
id: 1
type: story
title: "Staff and delegates sign in, and each role reaches only its screens and records"
parent: epic-accounts-roles-my-tickets
covers: ["E01-REQ-01", "E01-REQ-02", "E01-REQ-03", "E01-REQ-04", "E01-REQ-05", "E01-REQ-06", "E01-REQ-07", "E01-REQ-08", "E01-REQ-09", "E01-REQ-10", "E01-REQ-11", "E01-REQ-12", "E01-REQ-13", "E01-REQ-14"]
okrs: ["OKR-4"]
invariants: ["INV-7", "INV-8", "INV-11", "INV-13", "INV-14"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md"]
after: ["1.1", "1.6", "1.7"]
refined: true
hitl: true
risk: high
---

# Staff and delegates sign in, and each role reaches only its screens and records

## Description

Everyone signs in with a 6-digit email code; one role table, read by RLS and every function, decides access; Cloudflare Access adds a second gate to the console. A person seeds the first admin and configures the Access application.

## Requirements

- **E01-REQ-01 — Send code:** WHEN a person submits an email address on sign-in, Supabase Auth shall send a 6-digit code to that address.
- **E01-REQ-02 — No links:** Sign-in emails shall contain the code and no sign-in link.
- **E01-REQ-03 — Bot check:** IF the Turnstile challenge fails, THEN the sign-in form shall not send a code.
- **E01-REQ-04 — Start session:** WHEN a person enters a valid code, the portal shall start a session for that email.
- **E01-REQ-05 — Bad code:** IF the code is wrong or expired, THEN the portal shall refuse sign-in and offer a new code.
- **E01-REQ-06 — One role table:** The database shall hold every role assignment in one `user_roles` table read by `has_role()`.
- **E01-REQ-07 — Role implication:** `has_role()` shall treat admin as event team, and event team as check-in staff.
- **E01-REQ-08 (OKR-4) — Role changes audited:** WHEN an admin grants or revokes a role, the database shall write an audit row.
- **E01-REQ-09 — Token check:** IF a request carries a missing, invalid or expired token, THEN the Worker shall return `UNAUTHENTICATED`.
- **E01-REQ-10 — Query as user:** The Worker shall query Supabase with the caller's token and the publishable key.
- **E01-REQ-11 — Row-level security:** IF a user reads rows their roles do not allow, THEN the database shall return none of those rows.
- **E01-REQ-12 — Function caller check:** IF a user without the needed role calls a database function, THEN the function shall raise `FORBIDDEN`.
- **E01-REQ-13 — Console gate:** IF a person without a staff role opens `/admin` or `/api/admin/*`, THEN the portal shall refuse access.
- **E01-REQ-14 — Cloudflare Access:** Cloudflare Access shall require a staff identity for `/admin/*` and `/api/admin/*`, and not for `/checkin`.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-8` (secrets server-side), `INV-11` (audit), `INV-13` (components), `INV-14` (accessibility)
- Must not change: guest checkout and public event pages stay reachable without sign-in.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-01, E01-REQ-02 | Sign in with a test inbox | Email with 6 digits, no URL | Staging run |
| E01-REQ-05 | Expired code | Refused; "Send a new code" offered | Vitest + UI test |
| E01-REQ-07 | Admin user calls `has_role("check_in_staff")` | true | pgTAP |
| E01-REQ-09 | Tampered JWT | 401 `UNAUTHENTICATED` | Vitest |
| E01-REQ-11 | Delegate selects `user_roles` of others | 0 rows | pgTAP per-role suite (gate 4) |
| E01-REQ-12 | Plain user calls `grant_role` | `FORBIDDEN` | pgTAP grants test (gate 5) |
| E01-REQ-13, E01-REQ-14 | Delegate opens `/admin` | Access login, then refusal | Staging run |

Verify: On staging, a delegate and an event team user each sign in with an email code; only the event team user reaches `/admin`, and the per-role pgTAP suite passes.

## References

- parent — _bmad-output/conference-portal/tickets/epic-accounts-roles-my-tickets/epic-accounts-roles-my-tickets.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-2..AD-7, AD-27)

## Notes

- Assumption: The first admin is granted by a one-off seed migration a person runs; later grants use `grant_role()`.
- High-risk extra check: run the pgTAP grants test against every function granted to `authenticated` before merge.
