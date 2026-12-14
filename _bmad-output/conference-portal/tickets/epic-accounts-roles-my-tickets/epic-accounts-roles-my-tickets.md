---
type: epic
title: "Accounts, roles and My Tickets"
parent: conference-portal
covers: ["CAP-1", "CAP-5"]
okrs: ["OKR-3", "OKR-4"]
invariants: ["INV-7", "INV-8", "INV-9", "INV-11", "INV-13", "INV-14", "INV-15"]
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

# Accounts, roles and My Tickets

## Description

Delegates and Afrilink staff sign in with a 6-digit email code. One role table, read by row-level security and by every database function, decides what each person can see and do. A delegate sees their own tickets and QR codes in My Tickets. Source: PRD Epic Map `E01`; architecture AD-2..AD-7, AD-16, AD-17, AD-27.

## Outcome

Every user reaches only the screens and records their roles allow, and delegates answer their own ticket questions in the portal (`OKR-3`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-3 | Ticket and refund queries resolved in the portal | 0% | 50% | 75% | 90% | Portal actions ÷ (portal actions + tagged support emails), after the event | 2 |
| OKR-4 | Direct edits outside the portal, per event | All manual | ≤ 10 | 0 in event season | 0, no developer needed | Audit log plus logged manual SQL changes, after the event | 1 |

## Invariants

- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-8 — Secrets stay server-side:** The browser shall never receive the Supabase secret key, the PayFast passphrase or the Resend API key.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.

## Requirements

- **E01-REQ-01 — Send code:** WHEN a person submits an email address on sign-in, Supabase Auth shall send a 6-digit code to that address.
- **E01-REQ-02 — No links:** Sign-in emails shall contain the code and no sign-in link.
- **E01-REQ-03 — Bot check:** IF the Turnstile challenge fails, THEN the sign-in form shall not send a code.
- **E01-REQ-04 — Start session:** WHEN a person enters a valid code, the portal shall start a session for that email.
- **E01-REQ-05 — Bad code:** IF the code is wrong or expired, THEN the portal shall refuse sign-in and offer a new code.
- **E01-REQ-06 — One role table:** The database shall hold every role assignment in one `user_roles` table read by `has_role()`.
- **E01-REQ-07 — Role implication:** `has_role()` shall treat admin as event team, and event team as check-in staff.
- **E01-REQ-08 (OKR-4) — Role changes audited:** WHEN an admin grants or revokes a role, the database shall write an audit row.
- **E01-REQ-09 — Token check:** IF a request carries a missing, invalid or expired access token, THEN the Worker shall return `UNAUTHENTICATED`.
- **E01-REQ-10 — Query as user:** The Worker shall query Supabase with the caller's token and the publishable key for every signed-in request.
- **E01-REQ-11 — Row-level security:** IF a user reads rows their roles do not allow, THEN the database shall return none of those rows.
- **E01-REQ-12 — Function caller check:** IF a signed-in user without the needed role calls a database function, THEN the function shall raise `FORBIDDEN`.
- **E01-REQ-13 — Console gate:** IF a person without a staff role opens `/admin` or `/api/admin/*`, THEN the portal shall refuse access.
- **E01-REQ-14 — Cloudflare Access:** Cloudflare Access shall require a staff identity for `/admin/*` and `/api/admin/*`, and not for `/checkin`.
- **E01-REQ-15 — My Tickets list:** WHEN a delegate opens My Tickets, the portal shall list every non-void ticket naming that delegate, with its QR code.
- **E01-REQ-16 — Others' tickets:** IF a delegate requests a ticket that does not name them, THEN the portal shall refuse it.
- **E01-REQ-17 — Link by email:** WHEN a person signs in, the portal shall link the delegate record with the same email to that account.
- **E01-REQ-18 — Old links keep working:** The portal shall keep existing ticket and order links by UUID working.
- **E01-REQ-19 — Own details:** WHEN a delegate saves their details, the portal shall update only that delegate's record.
- **E01-REQ-20 (OKR-3) — Portal action recorded:** WHEN a delegate views a ticket or saves details, the portal shall record a portal-action event.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | Staff and delegates sign in, and each role reaches only its screens and rows | E01-REQ-01..14 | INV-7, INV-8, INV-11, INV-13, INV-14 | OKR-4 |
| **2** | Delegates see their own tickets and QR codes, and update their details | E01-REQ-15..20 | INV-7, INV-9, INV-13, INV-14, INV-15 | OKR-3 |

## Done when

- A delegate signs in with an email code and sees only their own tickets (`INV-7`).
- An event team user sees the console; a delegate cannot reach it.
- The pgTAP per-role suite passes (gate 4), and every function granted to signed-in users refuses a plain user (gate 5).
- Every role grant and revoke has an audit row (`INV-11`).

## Boundaries

- Non-goal: passwords and magic links (AD-5).
- Non-goal: the console's user-management screens (epic-organiser-console); this epic ships the role functions only.
- Touch point: delegate records are created at checkout; owner: epic-individual-registration.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map (E01)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-2..AD-7, AD-16, AD-17, AD-27)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture

## Notes

- Decision (2026-12-14): No `prd-epic` is needed; the PRD, the spine (AD-2..AD-7, AD-16, AD-27) and the UX system settle E01's behaviour.
- Assumption: The first admin account is granted by a one-off seed migration run by a person; later grants use `grant_role()`.
- Assumption: My Tickets keeps the last-loaded QR codes on the device for offline door use (EXPERIENCE.md State patterns).
