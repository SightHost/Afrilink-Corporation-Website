---
type: initiative
title: "Afrilink runs its annual conference from its own portal"
okrs: [OKR-1, OKR-2, OKR-3, OKR-4, OKR-5, OKR-6, OKR-7, OKR-8]
sources:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
companions:
  - _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md
  - _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/ux-system-conference-portal.md
  - _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
  - _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
  - _bmad-output/conference-portal/research-conference-portal-platforms-and-build/research-conference-portal-platforms-and-build.md
risk: high
---

# Afrilink runs its annual conference from its own portal

## Description

Afrilink sells, invoices, admits and remembers delegates for its annual events on its own portal, built on the existing Cloudflare Worker, Supabase (Free plan for the first event), PayFast and Resend stack. Delegates pay only the advertised ticket price. Scope, journeys and rules come from the [PRD](prd-conference-portal/prd-conference-portal.md) (v1.7.0); technical decisions come from the [architecture spine](arch-spine-conference-portal/arch-spine-conference-portal.md) (AD-1..AD-28).

## Outcome

Afrilink's event team, finance team and delegates run a full event cycle (sales, company bookings, door admission, refunds, invitations) through the portal, with checkout completion at or above 60% (`OKR-1`) and no direct database edits during event season (`OKR-4`).

## OKRs

All bands are proposals Afrilink has not yet graded.

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Children |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Paid orders ÷ checkouts started, per event | Not measured | 60% | 75% | 85% | `orders` by status, weekly in sales and at close | E02, E03 |
| OKR-2 | Median seconds from QR scan to admit decision | Manual lookup | ≤ 10 s | ≤ 3 s | ≤ 1 s, also offline | Check-in scan and decision times, event day | E05 |
| OKR-3 | Ticket and refund queries resolved in the portal | 0% | 50% | 75% | 90% | Portal actions ÷ (portal actions + tagged support emails), after the event | E01, E04 |
| OKR-4 | Direct edits outside the portal, per event | All manual | ≤ 10 | 0 in event season | 0, no developer needed | Audit log plus logged manual SQL changes, after the event | E01, E03, E04, E06 |
| OKR-5 | Confirmed company payment to all tickets issued | No flow | 2 business days | Same day | Automatic on match | Booking paid and ticket issued timestamps, monthly | E03 |
| OKR-6 | Refund request to paid or declined | Not tracked | 10 business days | 5 business days | 2 business days | Refund request timestamps, monthly | E04, E06 |
| OKR-7 | Returning delegates ÷ all delegates | Not measured | 20% | 35% | 50% | Delegate records linked across events, after each event | E07 |
| OKR-8 | PayFast fees absorbed (before VAT) ÷ ticket revenue | No sales | ≤ 3.3% | ≤ 2.8% | ≤ 2.3% | PayFast statements against revenue, after sales close | E02, E03 |

## Capabilities

| ID | Capability / Workstream | Owning Children | OKRs Moved |
| --- | --- | --- | --- |
| CAP-1 | Identity and roles: sign-in and role-based access for every user | E01, E06 | OKR-3, OKR-4 |
| CAP-2 | Ticket sales: ticket types, early-bird, promo codes, PayFast checkout, named tickets | E02 | OKR-1, OKR-8 |
| CAP-3 | Company booking: bulk orders, pro-forma, EFT, delegate assignment | E03 | OKR-1, OKR-5 |
| CAP-4 | Invoicing: pro-forma, tax invoices and credit notes | E02, E03, E04 | OKR-4, OKR-5 |
| CAP-5 | Delegate self-service: see tickets, manage details | E01, E04 | OKR-3 |
| CAP-6 | Refunds: request, approval, payout, voiding | E04, E06 | OKR-3, OKR-6 |
| CAP-7 | Check-in and attendance: QR scanning and admission records | E05 | OKR-2 |
| CAP-8 | Event operations: setup, orders, reports, exports, user management | E06 | OKR-4 |
| CAP-9 | Delegate database: one record across years, consent, invitations | E07 | OKR-7 |
| CAP-10 | Event history: archive entries on the main website | E08 | — |

F0 (Foundation) owns no capability; it delivers the shared enablers every epic builds on.

## Invariants

- **INV-1 — Hosting:** The portal shall run on Cloudflare Workers with Supabase as its only system of record.
- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-3 — Capacity hold:** IF a payment arrives for a sold-out ticket type, THEN the portal shall hold the order without tickets until the event team decides.
- **INV-4 — Named tickets:** IF a ticket has no named delegate at check-in, THEN the check-in app shall refuse admission until staff record a name.
- **INV-5 — Single admission:** IF staff scan an already checked-in ticket, THEN the check-in app shall refuse admission and show the first check-in time.
- **INV-6 — Void tickets:** IF staff scan a void ticket, THEN the check-in app shall refuse admission.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-8 — Secrets stay server-side:** The browser shall never receive the Supabase secret key, the PayFast passphrase or the Resend API key.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-10 — Consent before contact:** The portal shall send future-event invitations only to delegates with recorded opt-in consent.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money in ZAR cents, with VAT and PayFast fees inside the advertised price.

## Done when

- A delegate buys two named tickets with a promo code, each person receives a QR ticket, and the buyer receives a tax invoice (E02; `OKR-1`, `INV-12`).
- A booker buys 20 tickets by EFT, finance confirms it, and the booker names all 20 delegates (E03; `OKR-5`).
- Check-in staff admit a valid ticket in under 3 seconds and a second scan is refused (E05; `OKR-2`, `INV-5`).
- The event team sets up, publishes and runs an event with no direct database edits (E06; `OKR-4`, `INV-11`).
- The latest nightly backup restores into a clean database and passes the pgTAP suite (F0; AD-28).

## Boundaries

- Non-goal: a marketplace for other organisers' events.
- Non-goal: storing card details; PayFast's hosted page always takes card data.
- Non-goal: cashless payments, RFID, or currencies other than ZAR.
- Non-goal: booking fees, service fees or a separate payment-fee line for delegates.
- Non-goal (later): investor matchmaking, agenda/speakers/sponsors, badge printing, delegate ticket transfer, native app, wallet passes, accounting export.
- Touch point: Afrilink main website past-events section — reads published events and archive entries; owner: E08.

## References

- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Epic map
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md, section Delivery sequence
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md
- research — _bmad-output/conference-portal/research-conference-portal-platforms-and-build/research-conference-portal-platforms-and-build.md

## Notes

- Decision (2026-12-14): The PRD's architecture-proposed changes (F0, INV-14..INV-17, settled OQ-4, OQ-5, OQ-12, OQ-15) are approved by Afrilink.
- Decision (2026-12-14): Staging and production run on the Supabase Free plan for the first event, with nightly encrypted backups to Cloudflare R2 (AD-28).
- Decision (2026-12-14): The epic split is adopted verbatim from the PRD Epic Map, including F0; spikes S1–S4 sit as the first entries in F0.
- Decision (2026-12-14): Every signed-in app (delegate/company portal and organiser console) uses a left sidebar and follows the main website's design language (type, palette, logo, pill buttons, cards); the check-in app stays full-screen for one-handed phone use. See EXPERIENCE.md Navigation chrome.
- Decision (2026-12-14): The console's order conflict is accepted: E06 waits on E05 (and later epics) for single slices only, because each console slice is built beside the epic whose records it manages. Entry-level `after` lines carry the real order.
- Decision (2026-12-14): E06 stays one epic; its console slices A–D are sliced when E02 is refined, each waiting on the epic whose records it manages.
- Decision (2026-12-14): All nine epics are detailed into stories. Ready-to-build lanes: F0, E01, E02 (3.1, 3.3, 3.4), E06 slices A–D, E03, E05 (gated on OQ-14 and door-naming fields), E07 stories 1–2, E08. Blocked on product answers: E02 promo (3.2, 4.2), all of E04 (OQ-3 refund policy), E07 story 3 (anonymising a delegate with a live ticket).
- Open question: Part EFT payments, EFTs that arrive after a lapsed pro-forma, a second booker joining a company account (E03). Owner: Afrilink finance.
- Open question: Credit note for a refunded on-hold order — automatic (AD-9) or manual (SightHost)? E04 follows AD-9 until answered. Owner: architect with Afrilink finance.
- Open question: POPIA items for E07 — outbox retention age, consent wording and version, data-export scope, request intake and identity checks, account deletion vs unlink on anonymisation. Owner: Afrilink with legal.
- Open question: When is the next event (`OQ-1`)? It decides whether F0, E01, E02, E03, E05 and the E06 slices fit. Owner: Afrilink.
- Open question: Above what ticket revenue per event should production move to Supabase Pro (AD-28)? Owner: Afrilink.
- Open question: Who holds the backup decryption key, and where is it kept offline (AD-28)? Owner: Afrilink.
- Open question: Afrilink's VAT number, registered name and address for invoices (`OQ-6`). Needed before E02. Owner: Afrilink finance.
- Open question: Refund policy (`OQ-3`), company terms (`OQ-7`), venue connectivity (`OQ-8`), and once-per-day admission (`OQ-14`) remain open in the PRD. Owners as listed there.
- Assumption: INV-13 covers the existing corporate pages as well as the portal.
