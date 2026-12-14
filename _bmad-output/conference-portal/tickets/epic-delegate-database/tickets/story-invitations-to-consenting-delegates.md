---
id: 1
type: story
title: "The event team invites consenting past delegates, and anyone can opt out in one click or on their profile"
parent: epic-delegate-database
covers: ["E07-REQ-01", "E07-REQ-02", "E07-REQ-03", "E07-REQ-04", "E07-REQ-05", "E07-REQ-06", "E07-REQ-07", "E07-REQ-08", "E07-REQ-09", "E07-REQ-10", "E07-REQ-11", "E07-REQ-12", "E07-REQ-13", "E07-REQ-14", "E07-REQ-15", "E07-REQ-16", "E07-REQ-17", "E07-REQ-18", "E07-REQ-19", "E07-REQ-20", "E07-REQ-21", "E07-REQ-22", "E07-REQ-23", "E07-REQ-24", "E07-REQ-25", "E07-REQ-26"]
okrs: ["OKR-7"]
invariants: ["INV-7", "INV-10", "INV-11", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: ["1.7", "2.2", "3.1", "4.1"]
refined: true
hitl: true
risk: high
---

# The event team invites consenting past delegates, and anyone can opt out in one click or on their profile

## Description

The tracer path for E07 and `INV-10`: a delegate gives or withdraws invitation consent on `/account/profile`; an event team user on `/admin/invitations` picks the next edition and past events, previews the consenting recipient count, and sends; one outbox invitation per delegate leaves from the invitations subdomain with a signed opt-out link and a one-click `List-Unsubscribe` header. A person verifies the invitations sending subdomain (SPF, DKIM, DMARC) in Resend for staging and production and loads the consent wording version into settings.

## Requirements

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

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-10` (consent before contact), `INV-11` (audit trail), `INV-13` (components), `INV-14` (accessibility), `INV-15` (SAST)
- Must not change: E02's checkout consent capture (E02-REQ-14, E02-REQ-15) and the `consents` row shape it writes, except adding columns; the F0 signed-link format and `/api/links/:purpose/:id` route (F0-REQ-22); transactional mail stays on the transactional subdomain; audit rows hold ids and field names only (AD-20).
- Out of this story: delegate list and history (story 2), anonymisation and outbox retention (story 3), CSV exports (E06), Resend Marketing.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-01..03 | Delegate with no row opens profile, ticks and saves, then clears and saves | Shows "not given"; then one `given` row with wording version; then one `withdrawn` row | UI test + pgTAP |
| E07-REQ-04 | `update` and `delete` on `consents` as each role and as `service_role` via SQL | Refused; rows unchanged | pgTAP |
| E07-REQ-05, E07-REQ-08, E07-REQ-09 | Past event with delegates A (`given`), B (`given` then `withdrawn`), C (no row), D (`withdrawn` then `given`) | Recipients A and D only | pgTAP |
| E07-REQ-06, E07-REQ-07 | Draft target event; no past event chosen | Database refuses the draft target; console requires a past event | pgTAP + UI test |
| E07-REQ-10, E07-REQ-11 | Preview for a target event starting 2027-03-14 07:00 UTC | Count shown; preview reads "14 Mar 2027, 09:00 SAST", venue and event link | UI test |
| E07-REQ-12, E07-REQ-25 | Confirm send to 3 delegates; force one insert to fail | 3 outbox rows and 1 audit row, or none at all | pgTAP |
| E07-REQ-13 | Send time 2 hours ahead; drain runs now | Nothing sent; rows sent after the time | Vitest |
| E07-REQ-14 | Same target event sent twice; double-click confirm | Second send queues 0 rows | pgTAP |
| E07-REQ-15 | Delegate withdraws after queueing, before drain | Row cancelled; Resend fake receives nothing | Vitest |
| E07-REQ-16..18 | Drain sends an invitation and a ticket email | Invitation `from` on invitations subdomain with both headers and opt-out link; ticket email on transactional subdomain | Vitest (Resend fake) |
| E07-REQ-19, E07-REQ-23 | RFC 8058 POST `List-Unsubscribe=One-Click` to the header URL | One `withdrawn` row naming the send; 200 | Vitest + pgTAP |
| E07-REQ-20 | GET the opt-out link, then press the button | Page renders without sign-in; GET appends nothing; press appends one row | UI test + Vitest |
| E07-REQ-21 | Tampered `sig`, malformed id | 403 `LINK_INVALID`; no row | Vitest |
| E07-REQ-22 | Second POST for the same delegate | 200 confirmation; still one `withdrawn` row | Vitest |
| E07-REQ-24 | Send of 3 with 1 opt-out | Row shows sent 3, opt-outs 1, sender, time in SAST | UI test |
| E07-REQ-26 | Plain signed-in user and check-in staff call preview and send functions | `FORBIDDEN`; no rows | pgTAP gate 5 |
| E07-REQ-23, E07-REQ-33 | Consent rows E02 wrote before this migration | Each reads source `checkout` | pgTAP |
| INV-13, INV-14 | Each new screen | Built from `src/ui`; axe clean; status in words, never colour alone | UI test |
| INV-7 | Delegate reads `consents` | Own rows only; staff read all | pgTAP gate 4 |

Verify: On staging, the event team sends an invitation for the next edition to last year's delegates; only the consenting delegate receives it from the invitations subdomain, Gmail's unsubscribe button withdraws their consent, and a second send for the same event queues nothing.

## References

- parent — _bmad-output/conference-portal/tickets/epic-delegate-database/epic-delegate-database.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/account/profile` in `PortalShell` under "Profile"; `/admin/invitations` in `AdminShell` under "People"; left navy sidebar in the website's design language)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-library (`ConsentField` with `wordingVersion`, `DateTimePicker` for the send time)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions: confirm the send in a `ConfirmDialog`)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-14 subdomains and `List-Unsubscribe`, AD-20, AD-26 consent rows and selection, AD-27), section Contract index (consent rows and invitation selection; HMAC-signed link format)
- reference (read-only) — SightHost/sighthost `supabase/functions/announcement-send/index.ts` (count before send, deterministic per-recipient idempotency so a re-run queues only the missed)

## Notes

- Handoff: story 2 reads the consent `source` column (existing E02 rows read `checkout`) and the latest-consent rule this story adds.
- Seed code: F0 story 7 built `email_outbox`, `claim_outbox`, the drain, `worker/routes/links.js` with an empty handler registry for `unsubscribe`, and `LINK_SIGNING_SECRET`; E01 story 2 built `/account/profile` and `update_my_details()`.
- Open question: Consent wording text and version (Afrilink with legal). Staging uses a placeholder version.
- Open question: May the event team add their own subject line and message? This story ships the fixed event template.
- Assumption: A past delegate is named on a non-void paid ticket of a chosen past event, or bought a legacy ticket, whether or not they checked in.
- Assumption: One invitation per delegate per target event; no reminders.
- Assumption: The opt-out page needs a button press because mail scanners prefetch links; the one-click POST withdraws directly.
- Assumption: Unsubscribe links expire after 2 years.
- High-risk extra check: before the first production send, a person sends one invitation to a Gmail and an Outlook test inbox and confirms the unsubscribe button appears and withdraws consent.
