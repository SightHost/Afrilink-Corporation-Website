---
id: 3
type: story
title: "An admin anonymises a delegate on request without touching tax documents, and old email snapshots expire"
parent: epic-delegate-database
covers: ["E07-REQ-37", "E07-REQ-38", "E07-REQ-39", "E07-REQ-40", "E07-REQ-41", "E07-REQ-42", "E07-REQ-43", "E07-REQ-44", "E07-REQ-45", "E07-REQ-46", "E07-REQ-47", "E07-REQ-48", "E07-REQ-49"]
okrs: []
invariants: ["INV-7", "INV-10", "INV-11", "INV-13", "INV-14", "INV-16"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: [1, 2, "3.3", "3.4", "epic-refund-requests"]
refined: false
hitl: false
risk: high
---

# An admin anonymises a delegate on request without touching tax documents, and old email snapshots expire

## Description

AD-26's `anonymise_delegate`: from a delegate's page in `/admin/delegates`, an admin confirms with a reason, and the database replaces personal fields on the delegate, the orders they bought and their outbox rows, withdraws their consent and unlinks their account, while issued tax invoices and credit notes keep their snapshots for the 5-year VAT retention. A database job clears recipient and template data from outbox rows past the retention age in settings.

## Requirements

- **E07-REQ-37 — Anonymise delegate:** WHEN an admin confirms anonymising a delegate with a reason, the database shall replace the delegate's name, email, phone, job title and company.
- **E07-REQ-38 — Reason required:** IF an anonymise request has no reason, THEN the database shall refuse it.
- **E07-REQ-39 — Confirm dialog:** WHEN an admin presses "Anonymise", the console shall show a confirm dialog listing what is removed and what is kept.
- **E07-REQ-40 — Orders anonymised:** WHEN the database anonymises a delegate, it shall replace the buyer name, email and phone on orders that delegate bought.
- **E07-REQ-41 — Outbox anonymised:** WHEN the database anonymises a delegate, it shall replace their address and personal values in email outbox rows.
- **E07-REQ-42 — Tax documents kept:** The anonymise function shall leave every issued tax invoice and credit note unchanged.
- **E07-REQ-43 — Consent withdrawn on anonymise:** WHEN the database anonymises a delegate, it shall append a `withdrawn` consent row for each consent purpose.
- **E07-REQ-44 — Account unlinked:** WHEN the database anonymises a delegate, it shall unlink the delegate's sign-in account.
- **E07-REQ-45 — Anonymise audited:** WHEN the database anonymises a delegate, it shall write an audit row naming the admin, the delegate id and the reason.
- **E07-REQ-46 — Already anonymised:** IF the delegate is already anonymised, THEN the database shall refuse with `ALREADY_ANONYMISED`.
- **E07-REQ-47 — Admin only:** IF a user without the admin role anonymises a delegate, THEN the database shall raise `FORBIDDEN`.
- **E07-REQ-48 — Outbox retention:** WHEN a sent or failed outbox row passes the retention age in settings, the database job shall clear its recipient and template data.
- **E07-REQ-49 — Same email later:** IF an anonymised person checks out again with the same email, THEN the database shall create a new delegate record.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-10` (consent before contact), `INV-11` (audit trail), `INV-13` (components), `INV-14` (accessibility), `INV-16` (tax documents never change)
- Must not change: issued `documents` rows and stored PDFs (E02-REQ-38, AD-12); `audit_log` rows, which hold ids and field names only (AD-20); ticket ids and QR payloads (AD-17); raw payment notices until E02-REQ-67's 5-year redaction, unless the Open question below says otherwise.
- Out of this story: a POPIA data export (Parked in the epic); deleting the auth account (Open question); identity checks on the request, which happen before an admin acts.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-37, E07-REQ-40, E07-REQ-41 | Delegate who bought a paid order and has sent ticket and invitation outbox rows | Delegate, order buyer fields and outbox `recipient`/`data` hold no name, email or phone; email is a unique non-deliverable placeholder | pgTAP |
| E07-REQ-42 | Same delegate with a tax invoice and a credit note; hash rows and PDFs before and after | Hashes identical | pgTAP + Vitest |
| E07-REQ-38, E07-REQ-46 | No reason; second anonymise of the same delegate | Refused; `ALREADY_ANONYMISED` | pgTAP |
| E07-REQ-39 | Admin presses "Anonymise" | `ConfirmDialog` lists removed fields and kept tax documents, with a required reason field | UI test |
| E07-REQ-43 | Delegate with `given` invitation consent; then an invitation send | One `withdrawn` row per purpose; delegate not selected | pgTAP |
| E07-REQ-44 | Linked account signs in afterwards | Account has no delegate; My Tickets empty | pgTAP + Vitest |
| E07-REQ-45 | Anonymise | One audit row: admin id, delegate id, action, reason; no personal values in changed fields | pgTAP |
| E07-REQ-47 | Event team user, finance user and plain user call the function | `FORBIDDEN`; nothing changed | pgTAP gate 5 |
| E07-REQ-48 | Retention age set; rows sent before and after it; a pending row older than it | Only old sent and failed rows cleared; pending row kept | pgTAP |
| INV-11 | Hash existing `audit_log` rows before and after anonymise | Hashes identical; one new row only | pgTAP |
| INV-13, INV-14 | Each new screen | Built from `src/ui`; axe clean; status in words, never colour alone | UI test |
| E07-REQ-49 | Anonymised person buys again with their old email | New delegate id; old record stays anonymised | pgTAP |

Verify: On staging, an admin anonymises a delegate who has a paid order; the tax invoice row and PDF stay byte-identical, their email is gone from the delegate, order and outbox rows, and the next invitation send leaves them out.

## References

- parent — _bmad-output/conference-portal/tickets/epic-delegate-database/epic-delegate-database.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions: `ConfirmDialog` with a reason written to the audit trail)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/admin/delegates` in `AdminShell` under "People"; left navy sidebar in the website's design language)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-12, AD-20, AD-26 `anonymise_delegate`, AD-27)
- reference (read-only) — SightHost/sighthost `_bmad-output/RUNBOOK_POPIA_DATA_REQUESTS.md` section 4 (anonymise, never hard-delete; tax records kept; placeholder email pattern)

## Notes

- Unknown: May an admin anonymise a delegate who holds a live ticket for an event not yet held? The ticket would lose its name, and `INV-4` refuses it at the door. Settle before start.
- Open question: Does anonymising delete the sign-in account or only unlink it? This story only unlinks.
- Open question: Does anonymising redact raw PayFast notices (which hold the payer's name and email) before E02-REQ-67's 5 years?
- Open question: Retention age for sent and failed outbox rows. Until Afrilink names it, the setting is empty and the job clears nothing.
- Assumption: Only admins anonymise; the reason holds a request reference, not personal details.
- High-risk extra check: run the restore drill (F0 story 8) after an anonymisation on staging and confirm the restored documents bucket and rows match the pre-anonymisation hashes.
