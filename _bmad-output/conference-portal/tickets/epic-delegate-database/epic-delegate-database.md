---
type: epic
title: "Delegate database and invitations"
parent: conference-portal
covers: ["CAP-9"]
okrs: ["OKR-7"]
invariants: ["INV-7", "INV-10", "INV-11", "INV-13", "INV-14", "INV-15", "INV-16"]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
companions:
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
  - _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
after: []
refined: false
risk: high
---

# Delegate database and invitations

## Description

One delegate record per person across events with ticket and attendance history, consent records, pre-filled details for returning delegates, and invitations to the next edition sent only to consenting delegates. Delegates give or withdraw consent on their profile or with one click from any invitation, and an admin can anonymise a delegate on request without altering tax documents. Source: PRD Epic Map `E07`, journey `UJ-5`; architecture AD-14, AD-16, AD-20, AD-26.

## Outcome

At least 20% of next year's delegates are returning delegates (`OKR-7`), with every invitation sent only to a delegate whose latest consent is given (`INV-10`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-7 | Returning delegates ÷ all delegates | Not measured | 20% | 35% | 50% | Checked-in delegates at an event who checked in at an earlier one ÷ all checked-in delegates, after each event (E07-REQ-34, E07-REQ-35) | 2 |
| OKR-7 counter-metric | Opt-outs per invitation sent | Not measured | — | — | — | Withdrawn consent rows linked to an invitation send ÷ invitations sent (E07-REQ-23, E07-REQ-24) | 1 |

## Invariants

- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-10 — Consent before contact:** The portal shall send future-event invitations only to delegates with recorded opt-in consent.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.

## Requirements

Consent and invitations (story 1):

- **E07-REQ-01 — Profile consent shown:** WHEN a delegate opens their profile, the portal shall show their current invitation consent and its wording.
- **E07-REQ-02 — Give consent:** WHEN a delegate saves their profile with invitation consent ticked, the database shall append a `given` consent row with the wording version.
- **E07-REQ-03 — Withdraw consent:** WHEN a delegate saves their profile with invitation consent cleared, the database shall append a `withdrawn` consent row.
- **E07-REQ-04 — Consent rows never change:** IF any caller updates or deletes a consent row, THEN the database shall refuse the change.
- **E07-REQ-05 — Latest row wins:** The database shall take a delegate's consent for a purpose from their latest consent row for that purpose.
- **E07-REQ-06 — Invitation events:** WHEN an event team user creates an invitation, the console shall require one target event and one or more past events.
- **E07-REQ-07 — Unpublished target:** IF the target event is not published, THEN the database shall refuse the invitation.
- **E07-REQ-08 — Consenting recipients only:** The invitation sender shall select only delegates of the chosen past events whose latest `event_invitations` consent row is `given`.
- **E07-REQ-09 — No consent row:** IF a delegate has no `event_invitations` consent row, THEN the invitation sender shall leave that delegate out.
- **E07-REQ-10 — Preview:** Before sending, the console shall show the recipient count and a preview of the invitation.
- **E07-REQ-11 — Invitation content:** The invitation shall name the target event, its dates in SAST and its venue, and link to its event page.
- **E07-REQ-12 — Queue in one transaction:** WHEN an event team user confirms a send, the database shall queue one outbox invitation per selected delegate in one transaction.
- **E07-REQ-13 — Send time:** WHERE the event team user sets a send time, the outbox drain shall send no invitation of that send before it.
- **E07-REQ-14 — Once per target event:** IF a delegate already has an invitation for the same target event, THEN the database shall queue no second one.
- **E07-REQ-15 — Consent rechecked at send:** IF a delegate's latest consent is not `given` when the drain reaches their invitation, THEN the drain shall cancel it unsent.
- **E07-REQ-16 — Invitations subdomain:** The outbox drain shall send invitations from the invitations sending subdomain, never the transactional one.
- **E07-REQ-17 — Opt-out link:** Every invitation shall carry a signed opt-out link.
- **E07-REQ-18 — One-click header:** Every invitation shall carry `List-Unsubscribe` and `List-Unsubscribe-Post` headers pointing to the signed unsubscribe route.
- **E07-REQ-19 — One-click unsubscribe:** WHEN the unsubscribe route receives a valid one-click POST, the database shall append a `withdrawn` consent row for that delegate.
- **E07-REQ-20 — Opt-out page:** WHEN a person opens a valid opt-out link, the portal shall show a page whose one button withdraws consent without sign-in.
- **E07-REQ-21 — Bad unsubscribe link:** IF an unsubscribe link is tampered with or malformed, THEN the route shall refuse it and append no consent row.
- **E07-REQ-22 — Already withdrawn:** IF the delegate's latest consent is already `withdrawn`, THEN the unsubscribe route shall confirm the opt-out and append no row.
- **E07-REQ-23 — Opt-out source:** WHEN the unsubscribe route appends a `withdrawn` row, the database shall record the invitation send it came from.
- **E07-REQ-24 (OKR-7) — Send results:** The invitations page shall show each send's target event, sender, time, invitations sent and opt-outs.
- **E07-REQ-25 — Send audited:** WHEN an event team user confirms an invitation send, the database shall write an audit row naming the sender and the send.
- **E07-REQ-26 — Event team only:** IF a user without the event team role previews or sends an invitation, THEN the database shall raise `FORBIDDEN`.

Returning delegates (story 2):

- **E07-REQ-27 — Pre-filled buyer:** WHEN a signed-in delegate opens checkout, checkout shall pre-fill the buyer name, email and phone from their delegate record.
- **E07-REQ-28 — Guest checkout unchanged:** IF the buyer is not signed in, THEN checkout shall leave the buyer details empty and require no sign-in.
- **E07-REQ-29 — Sign in from checkout:** WHEN a signed-out buyer chooses to sign in from checkout, the portal shall return them to the same checkout after sign-in.
- **E07-REQ-30 — Delegate list:** WHEN an event team user opens Delegates, the console shall list delegates with name, email, events attended and current consent.
- **E07-REQ-31 — Delegate search:** WHEN an event team user searches Delegates by name or email, the console shall list only matching delegates.
- **E07-REQ-32 — Ticket history:** WHEN an event team user opens a delegate, the console shall list each of their tickets with event, ticket type, state and check-in time.
- **E07-REQ-33 — Consent history:** WHEN an event team user opens a delegate, the console shall list every consent row with purpose, choice, wording version, source and time.
- **E07-REQ-34 — Returning delegate:** The database shall count a delegate as returning at an event when they checked in at an earlier event.
- **E07-REQ-35 (OKR-7) — Returning rate:** The console shall show, per event, returning checked-in delegates ÷ all checked-in delegates.
- **E07-REQ-36 — Delegate records for staff only:** IF a user without the event team role requests the delegate list or a delegate record, THEN the portal shall refuse it.

Anonymisation and retention (story 3):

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

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | The event team invites consenting past delegates, and anyone can opt out in one click or on their profile | E07-REQ-01..26 | INV-7, INV-10, INV-11, INV-13, INV-14, INV-15 | OKR-7 (counter-metric) |
| **2** | Returning delegates check out with details pre-filled, and the event team sees each delegate's history | E07-REQ-27..36 | INV-7, INV-13, INV-14, INV-15 | OKR-7 |
| **3** | An admin anonymises a delegate on request without touching tax documents, and old email snapshots expire | E07-REQ-37..49 | INV-7, INV-10, INV-11, INV-13, INV-14, INV-16 | — |

## Done when

- The event team sends next-edition invitations only to consenting past delegates; a delegate who withdraws after queueing receives nothing (`INV-10`).
- An invitation's one-click `List-Unsubscribe` POST and its opt-out page each append one `withdrawn` consent row, and the next send leaves that delegate out.
- A returning delegate's details are pre-filled at checkout, and guest checkout still needs no sign-in.
- Returning ÷ all checked-in delegates per event (`OKR-7`) and opt-outs per invitation sent can each be read with one query.
- Anonymising a delegate leaves their tax documents byte-identical (`INV-16`) and their audit rows unchanged.
- The pgTAP per-role suite covers every new table and function (gates 4 and 5).

## Boundaries

- Non-goal: marketing campaign tooling beyond invitations: no reminders, segments beyond past events, open or click tracking, or Resend Marketing (spine deferred decision; revisit when the list exceeds Resend Pro).
- Non-goal: delegate CSV exports (E06 "delegate list exports", AD-26 formula escaping).
- Non-goal: merging or correcting delegate emails (AD-16; E01 designs the admin function).
- Parked: a delegate data export for POPIA access requests, until Afrilink answers the Open question below.
- Touch point: consent capture at checkout and the `consents` table; owner: epic-individual-registration (E02-REQ-14, E02-REQ-15).
- Touch point: delegate records, `/account/profile` and `update_my_details()`; owner: epic-accounts-roles-my-tickets story 2.
- Touch point: outbox, drain and signed links (`/api/links/:purpose/:id`); owner: epic-foundation story 7.
- Touch point: check-in times that feed attendance and `OKR-7`; owner: epic-check-in-attendance.
- Touch point: credit notes that anonymisation must leave unchanged; owner: epic-refund-requests.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, sections Epic map (E07), Journeys (UJ-5), Invariants (INV-10, INV-16), Success metrics (OKR-7, counter-metrics), Risks (POPIA)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-14, AD-16, AD-20, AD-26, AD-27), sections Core entity ownership, Contract index, Explicitly deferred decisions
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/account/profile`, `/admin/delegates`, `/admin/invitations`; left navy sidebar)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 7)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- reference (read-only) — SightHost/sighthost `supabase/functions/announcement-send/index.ts` (dry-run count before send, deterministic per-recipient idempotency), `supabase/functions/popia-data-export/index.ts` and `supabase/functions/customer-data-export/index.ts` (access exports), `supabase/functions/contact-email-manage/index.ts` (confirmed-address handling), `_bmad-output/RUNBOOK_POPIA_DATA_REQUESTS.md` (anonymise, never hard-delete; tax records kept)

## Notes

- Decision (2026-12-14): No `prd-epic` is needed; the PRD, the spine (AD-14, AD-16, AD-20, AD-26) and UX Flow 7 settle E07 except the anonymisation rules below.
- Decision (2026-12-14): Sliced into 3 stories built 1, 2, 3: story 1 proves INV-10 end to end (the riskiest path), story 2 follows because its delegate pages read the consent source and latest-consent rule story 1 adds and both add console pages under "People", story 3 goes last because it scrubs the records stories 1 and 2 create.
- Decision (2026-12-14): Cross-epic prerequisites: `1.7` outbox, drain and signed-link route; `2.2` delegates, `/account/profile` and `update_my_details()`; `3.1` the `consents` table, checkout consent and named delegates; `4.1` published events (story 1 targets one; story 2 lists events in the console); `6.1` check-in times for attendance and `OKR-7`; `3.3` issued tax invoices and `3.4` payment notices that story 3 must leave unchanged; `epic-refund-requests` for credit notes, not yet sliced.
- Decision (2026-12-14): Invitations go through the F0 outbox (AD-14), not Resend Marketing; 2,000 delegates per event is inside the Resend Pro allowance, the spine's revisit trigger.
- Decision (2026-12-14): Anonymisation follows SightHost's runbook principle (anonymise, never hard-delete; tax records kept), enforced in a database function rather than a manual SQL runbook (AD-26, AD-27). SightHost's code is cited, not copied.
- Decision (2026-12-14): The UX decision of 2026-12-14 (commit 7e9371a) holds: `/account/profile` sits in `PortalShell` and `/admin/delegates`, `/admin/invitations` sit under "People" in `AdminShell`, both with the left navy sidebar.
- Open question: Consent wording text and version for checkout and profile. Owner: Afrilink with legal. Staging uses a placeholder version.
- Open question: May the event team add their own subject line and message to an invitation, or is the fixed event template enough? Adding a field later needs no schema change to sends.
- Open question: May an admin anonymise a delegate who holds a live ticket for an event not yet held? The ticket would lose its name, and `INV-4` refuses it at the door. Blocks story 3.
- Open question: Does anonymising delete the sign-in account or only unlink it, and does it redact raw PayFast notices before E02-REQ-67's 5 years?
- Open question: Retention age for sent and failed outbox rows, which keep buyer name and email snapshots (F0 story 7 ticket-email `data`). Owner: Afrilink with legal. E07-REQ-48 reads it from settings.
- Open question: Is a delegate data export (POPIA s23 right of access) in this initiative? It is not in the PRD; SightHost has self-serve and staff exports. Parked until answered.
- Open question: Who receives POPIA requests and verifies identity before an admin anonymises (Information Officer, intake channel)? Owner: Afrilink.
- Assumption: A past delegate is a delegate named on a non-void paid ticket of a chosen past event, or the buyer of a legacy ticket, whether or not they checked in.
- Assumption: One invitation per delegate per target event; reminders are out of scope.
- Assumption: The opt-out link opens a page with one confirm button, because mail scanners prefetch links; the `List-Unsubscribe-Post` one-click POST withdraws directly (RFC 8058).
- Assumption: Unsubscribe links carry an expiry of 2 years, so an old invitation still opts out.
- Assumption: Only admins anonymise, and the reason holds a request reference, not personal details (AD-20).
- Assumption: Consent given on the profile covers named delegates who never saw checkout consent (E02 records the buyer only).
- Assumption: OKR-7's "attended a previous one" means checked in at an earlier event on the portal; events before the portal have no check-in times.
- Assumption: The returning rate appears on the Delegates page with an event filter; UX does not place it.
- Open question: The PRD counter-metric counts unsubscribes and POPIA complaints; should spam complaints be measured (for example a Resend complaint webhook), or parked? E07 counts opt-outs only.
- Assumption: A legacy ticket with no named delegate counts toward its buyer's delegate record for history and `OKR-7`, as `can_see_ticket()` does.
