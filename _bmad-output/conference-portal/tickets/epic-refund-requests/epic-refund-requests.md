---
type: epic
title: "Refund requests"
parent: conference-portal
covers: ["CAP-6"]
okrs: ["OKR-3", "OKR-6"]
invariants: ["INV-2", "INV-6", "INV-7", "INV-11", "INV-12", "INV-13", "INV-14", "INV-15", "INV-16", "INV-17"]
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

# Refund requests

## Description

A buyer or company booker requests a refund for chosen tickets from the portal, the event team approves or declines it, and finance pays it through the PayFast Refunds API or records a refund paid outside the portal. Recording the refund voids the tickets and issues a credit note from the one gapless counter. The same path refunds on-hold orders and settles disputed ones. Source: PRD Epic Map `E04`, `UJ-3`; architecture AD-8, AD-9, AD-11, AD-12, AD-13, AD-14, AD-17, AD-19, AD-20, AD-27.

## Outcome

Delegates get refund decisions within 10 business days (`OKR-6`) without emailing Afrilink (`OKR-3`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-3 | Ticket and refund queries resolved in the portal | 0% | 50% | 75% | 90% | `portal_actions` refund-request rows ÷ (portal actions + tagged support emails), after the event | 1 |
| OKR-6 | Refund request to paid or declined | Not tracked | 10 business days | 5 business days | 2 business days | `refund_requests` state timestamps, monthly | 1, 2 |

## Invariants

- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-6 — Void tickets:** IF staff scan a void ticket, THEN the check-in app shall refuse admission.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money in ZAR cents, with VAT and PayFast fees inside the advertised price.

## Requirements

- **E04-REQ-01 — Refund request:** WHEN an order's buyer or company booker requests a refund for chosen tickets with a reason, the database shall record a refund request.
- **E04-REQ-02 — Policy summary:** The refund request form shall show the event's refund policy summary.
- **E04-REQ-03 — Deadline in the portal:** IF the event's refund deadline has passed, THEN the order page shall show the policy and a contact link instead of "Request refund".
- **E04-REQ-04 — Deadline in the database:** IF a refund request arrives after the event's refund deadline, THEN the database shall refuse it with `REFUND_CLOSED`.
- **E04-REQ-05 — Reason required:** IF a refund request has no reason, THEN the database shall refuse it.
- **E04-REQ-06 — Eligible tickets:** IF a chosen ticket is void or already in an open refund request, THEN the database shall refuse the request.
- **E04-REQ-07 — Others' orders:** IF a user who is neither the order's buyer nor its company's booker requests a refund, THEN the database shall raise `FORBIDDEN`.
- **E04-REQ-08 — Bot check:** IF the Turnstile token fails server verification, THEN the Worker shall not record the refund request.
- **E04-REQ-09 — Requested state:** WHEN a refund request is recorded, the database shall set the order to `refund_requested`.
- **E04-REQ-10 — Tickets stay valid:** WHILE a refund request is open, the database shall leave its tickets valid.
- **E04-REQ-11 — Request shown:** WHILE a refund request is open, the order page shall show "Refund requested" and a dated timeline entry.
- **E04-REQ-12 (OKR-3) — Portal action:** WHEN a user submits a refund request, the portal shall record a portal-action event.
- **E04-REQ-13 — Event-team alert:** WHEN a refund request is recorded, the portal shall raise an event-team alert.
- **E04-REQ-14 (OKR-6) — State times:** The database shall store the time of every refund request state change.
- **E04-REQ-15 — Approve:** WHEN an event team user approves a refund request with a reason, the database shall set the request approved.
- **E04-REQ-16 — Decline:** WHEN an event team user declines a refund request with a reason, the database shall set the request declined.
- **E04-REQ-17 — Order after decline:** WHEN a refund request is declined, the database shall return the order to its status before the request.
- **E04-REQ-18 — Decision reason:** IF an event team user approves or declines without a reason, THEN the database shall refuse the decision.
- **E04-REQ-19 — Decision role:** IF a caller without the event team role decides a refund request, THEN the database shall raise `FORBIDDEN`.
- **E04-REQ-20 — Decision email:** WHEN a refund request is approved or declined, the database shall queue an email to the requester stating the decision.
- **E04-REQ-21 — Finance alert:** WHEN a refund request is approved, the portal shall raise a finance alert.
- **E04-REQ-22 — PayFast refund:** WHEN a finance user pays an approved refund on a PayFast payment, the Worker shall request the refund through the PayFast Refunds API.
- **E04-REQ-23 — PayFast refused:** IF the PayFast Refunds API refuses or fails, THEN the Worker shall leave the request approved and show PayFast's message.
- **E04-REQ-24 — PayFast accepted:** WHEN the PayFast Refunds API accepts a refund, the Worker shall call `record_refund` with PayFast's refund reference.
- **E04-REQ-25 — Manual refund:** WHEN a finance user records a refund paid outside the portal with method, reference and date, `record_refund` shall record it.
- **E04-REQ-26 — Finance only:** IF a caller without the finance role calls `record_refund`, THEN the function shall raise `FORBIDDEN`.
- **E04-REQ-27 — Approved only:** IF the refund request is not approved, THEN `record_refund` shall refuse it.
- **E04-REQ-28 — Repeat reference:** IF `record_refund` receives a refund reference it has recorded before, THEN it shall return the earlier result unchanged.
- **E04-REQ-29 — Void tickets:** WHEN `record_refund` records a refund, the database shall void each refunded ticket in the same transaction.
- **E04-REQ-30 — Credit note:** WHEN `record_refund` records a refund, the database shall issue one credit note numbered `CN-NNNNNN` from the counter shared with tax invoices.
- **E04-REQ-31 — Whole tickets:** The credit note shall reverse each refunded ticket at that ticket's stored gross and VAT amounts.
- **E04-REQ-32 — Invoice reference:** The credit note shall name the tax invoice it corrects.
- **E04-REQ-33 — Credit note snapshot:** WHEN the database issues a credit note, it shall store supplier, buyer, lines, VAT and totals in the document row.
- **E04-REQ-34 — Credit note never changed:** IF any caller updates or deletes an issued credit note row, THEN the database shall refuse the change.
- **E04-REQ-35 — Refunded order:** WHEN a refund voids the last valid ticket on an order, the database shall set the order `refunded`.
- **E04-REQ-36 — Partly refunded order:** WHEN a refund leaves valid tickets on an order, the database shall set the order `partly_refunded`.
- **E04-REQ-37 — Refund ceiling:** IF a refund would exceed the amount paid less earlier refunds, THEN `record_refund` shall refuse it.
- **E04-REQ-38 — Payment refunded:** WHEN `record_refund` records a refund, the database shall mark the payment fully or partly refunded.
- **E04-REQ-39 — Refund audited:** WHEN `record_refund` records a refund, the database shall write an audit row naming the finance user, method and reference.
- **E04-REQ-40 — Credit note PDF:** WHEN a credit note has no stored PDF, the Worker render job shall render it from its snapshot and store it once.
- **E04-REQ-41 — Refund email:** WHEN a credit note PDF is stored, the database shall queue an email to the buyer with a signed credit note link.
- **E04-REQ-42 — Void pass:** WHEN a ticket is voided by a refund, its ticket pass shall show "Void".
- **E04-REQ-43 — Credit note link:** WHEN a refund is recorded, the order page shall show a link to the credit note.
- **E04-REQ-44 — Refund an on-hold order:** WHEN an event team user refunds an on-hold order with a reason, the database shall record an approved refund request for the order.
- **E04-REQ-45 — On-hold credit note:** WHEN a refund of an on-hold order is recorded, the credit note shall reverse the lines of the order's tax invoice.
- **E04-REQ-46 — Accept a reversal:** WHEN a finance user accepts a disputed order's reversal with a reason, `record_refund` shall record it with method `reversal` and send no money.
- **E04-REQ-47 — Resolve a dispute:** WHEN a finance user resolves a disputed order in Afrilink's favour with a reason, the database shall return the order to `paid`.
- **E04-REQ-48 — Dispute role:** IF a caller without the finance role resolves a disputed order, THEN the database shall raise `FORBIDDEN`.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | A buyer or booker asks for a refund in the portal, and the event team approves or declines it | E04-REQ-01..21 | INV-7, INV-11, INV-13, INV-14, INV-15 | OKR-3, OKR-6 |
| **2** | Finance pays an approved refund, the tickets are voided and a credit note is issued | E04-REQ-22..43 | INV-6, INV-7, INV-11, INV-12, INV-16, INV-17 | OKR-6 |
| **3** | On-hold orders are refunded and disputed orders are settled, each with a credit note where money went back | E04-REQ-44..48 | INV-2, INV-7, INV-11, INV-12, INV-16 | — |

## Done when

- A delegate requests a refund, the event team approves it, and the money is returned.
- The refunded ticket no longer scans (`INV-6`) and a credit note is on record in the unbroken sequence (`INV-12`, pgTAP gate 2 with mixed invoices and credit notes).
- A R5 live refund passes in production before sales open (gate 1).
- Refund request to decision and to payment (`OKR-6`), and refund-request portal actions (`OKR-3`), can each be read with one query.
- The refunds counter-metric (refunds paid ÷ tickets sold, per event) can be read with one query.

## Boundaries

- Non-goal: delegate-to-delegate ticket transfer (`OQ-9`).
- Non-goal: goodwill credits or credits on account; every refund returns money for whole tickets or settles a reversal.
- Touch point: console slice D (refund requests list and decisions, refund payout, on-hold and disputed actions); owner: epic-organiser-console.
- Touch point: tax invoices, the document counter, the documents table, `apply_payment` and the `disputed` state are owned by epic-individual-registration; E04 adds the credit note kind and the refund transitions.
- Touch point: check-in refuses void tickets in `admit_ticket`; owner: epic-check-in-attendance.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, sections Epic map (E04), Journeys (UJ-3), Shared nouns and seams (order lifecycle, Payment, Refund request), Deferred decisions and risks (OQ-3, OQ-4, OQ-9)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-9, AD-11, AD-12, AD-13, AD-14, AD-17, AD-19, AD-20, AD-27), sections Contract index, Structural seed and operations (gates 1, 2)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 3)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Delegate portal and Company booker routes; left navy sidebar)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- spike — _bmad-output/conference-portal/tickets/epic-foundation/tickets/spike-payfast-sandbox-itn-on-staging.md (Refunds API in sandbox; R5 live refund plan)
- reference (read-only) — SightHost/sighthost `supabase/functions/refund-record/index.ts`, `supabase/migrations/20260717155917_refund_recording_foundation.sql` (refund recorded after the money moved, reason required, already-refunded guard, audit row with before and after), `memory/ad16_credit_notes_manual_refunds_ticket_driven.md`, `supabase/functions/payfast-webhook/index.ts` (reversal handled as a refund for staff to finish)
- review — _bmad-output/conference-portal/sighthost-suggested-changes.md (gap-free counter, snapshots)

## Notes

- Decision (2026-12-14): No `prd-epic` is written in this unattended run; the PRD (`UJ-3`, order lifecycle), the spine and UX Flow 3 settle the flow, and the open policy questions below are Afrilink's to answer, not discovery work.
- Decision (2026-12-14): Sliced into 3 stories in one code lane (refund request functions, `record_refund`, credit notes), built 1, 2, 3. Console slice D is three E06 entries, each after the E04 story whose functions it calls.
- Decision (2026-12-14): The PayFast Refunds API is the default path with a manual-record fallback (`OQ-4`, partly settled in PRD 1.7.0); spike S2 and the R5 live refund confirm it.
- Decision (2026-12-14): From SightHost, keep refund recording after the money moves, a required reason, the already-refunded guard and the audit row with before and after. Do not adopt its `nextval` credit-note numbers, its `numeric` amounts, its zero-VAT credit notes or its actor parameter (AD-11, AD-13, AD-27).
- Open question: the refund policy: who may get a refund, until when, and whether the PayFast fee is kept (`OQ-3`). Owner: Afrilink with legal. Needed before E04 starts and for PayFast live verification. Every E04 story waits on it.
- Open question: may a named delegate who did not buy the ticket request a refund (`OQ-3`, who)? The requirements allow only the order's buyer or its company's booker.
- Open question: if Afrilink keeps the PayFast fee, how is the kept amount shown, given credit notes reverse whole tickets (AD-13)? Owner: Afrilink finance.
- Open question: is the credit note for a refunded on-hold order issued automatically (spine AD-9) or by finance by hand (SightHost's AD-16)? Owner: architect with Afrilink finance. The requirements follow AD-9 until answered.
- Open question: does the decline email state the event team's reason? Owner: Afrilink event team.
- Open question: may a checked-in ticket be refunded? Owner: Afrilink (`OQ-3`).
- Assumption: E04 owns the `disputed → refunded` and `disputed → paid` transitions (PRD order lifecycle), because accepting a reversal issues a credit note; the PRD names no owner.
- Assumption: The refund policy summary and the refund deadline are per-event settings that a person loads once `OQ-3` is answered.
- Assumption: A refund request's money returns to the original payment method: PayFast payments through the Refunds API, EFT payments by finance EFT recorded manually.
- Assumption: Event-team and finance alerts are outbox emails to an address in settings plus a console flag, as in E02.
- Assumption: No `ux-epic` or `arch-epic` is written for E04; Flow 3 and the spine settle screens and contracts, and the build plan fixes columns and signatures.
- Note: until this epic ships, refunds are processed manually and logged.
