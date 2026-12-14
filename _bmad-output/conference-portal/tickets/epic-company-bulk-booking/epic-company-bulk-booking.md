---
type: epic
title: "Company bulk booking"
parent: conference-portal
covers: ["CAP-3"]
okrs: ["OKR-1", "OKR-5"]
invariants: ["INV-2", "INV-7", "INV-11", "INV-12", "INV-13", "INV-14", "INV-15", "INV-16", "INV-17"]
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

# Company bulk booking

## Description

A company booker opens a company account, books seats across one or more ticket types against a pro-forma invoice, and pays by card through PayFast or by EFT, which finance matches. The paid booking gets a tax invoice and unassigned tickets, and the booker names, uploads or replaces delegates. Source: PRD Epic Map `E03`, `UJ-2`; architecture AD-8, AD-9, AD-11, AD-12, AD-13, AD-16, AD-17, AD-19, AD-20, AD-27.

## Outcome

Company bookers buy in bulk and have every ticket issued within 2 business days of confirmed payment (`OKR-5`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Paid orders ÷ checkouts started, per event | Not measured | 60% | 75% | 85% | Company `orders` created versus reaching `paid`, per event, weekly in sales and at close | 1, 2 |
| OKR-5 | Confirmed company payment to all tickets issued | No flow | 2 business days | Same day | Automatic on match | `payments.confirmed_at` versus the order's ticket `created_at`, monthly | 2 |

## Invariants

- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-11 — Audit trail:** The portal shall record actor, time and change for every refund, manual payment, role change and ticket reassignment.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money in ZAR cents, with VAT and PayFast fees inside the advertised price.

## Requirements

- **E03-REQ-01 — Company sign-up:** WHEN a signed-in user registers a company with billing name and billing address, the database shall create the company and make that user its booker.
- **E03-REQ-02 — Company VAT number:** WHERE a company gives a VAT number, the database shall store it on the company.
- **E03-REQ-03 — Bot check:** IF the Turnstile token fails server verification, THEN the Worker shall not create the company.
- **E03-REQ-04 — Own company only:** IF a company booker reads another company's bookings or documents, THEN the database shall return none of those rows.
- **E03-REQ-05 — Booker sees company tickets:** The `can_see_ticket()` helper shall let a company booker see every ticket on their company's orders.
- **E03-REQ-06 (OKR-1) — Booking request:** WHEN a booker submits ticket quantities across one or more ticket types, the database shall create an `awaiting_eft` company order with one line per type.
- **E03-REQ-07 — Booking price:** The database shall price each company order line at the ticket type's price in effect when the booking is created.
- **E03-REQ-08 — Company order limit:** IF a booking requests more tickets than the company order limit setting, THEN the database shall refuse the booking.
- **E03-REQ-09 — Sold out:** IF fewer seats are available than a booking requests, THEN the database shall refuse it with `SOLD_OUT`.
- **E03-REQ-10 — Pro-forma seat hold:** WHERE the pro-forma hold period setting is above zero, the database shall hold the booking's seats for that period.
- **E03-REQ-11 — Pro-forma issue:** WHEN the database creates a company order, it shall issue a pro-forma numbered `PF-NNNNNN` from the pro-forma series.
- **E03-REQ-12 — Not a tax invoice:** Every pro-forma PDF shall state that it is not a tax invoice.
- **E03-REQ-13 — Pro-forma snapshot:** WHEN the database issues a pro-forma, it shall store company, lines, VAT, total and due date in the document row.
- **E03-REQ-14 — Pro-forma PDF:** WHEN a pro-forma has no stored PDF, the Worker render job shall render it from its snapshot and store it once.
- **E03-REQ-15 — Pro-forma email:** WHEN a pro-forma PDF is stored, the database shall queue an email to the booker with a signed pro-forma link.
- **E03-REQ-16 — EFT details:** WHILE a booking awaits EFT, the booking page shall show Afrilink's bank details, the EFT reference and the amount due.
- **E03-REQ-17 — Pro-forma lapse:** WHEN a pro-forma's validity period ends unpaid, the database job shall cancel the order and release its seats.
- **E03-REQ-18 — New pro-forma:** WHEN a booker requests a new pro-forma for a cancelled booking, the portal shall create a new booking with the same lines.
- **E03-REQ-19 — Card payment:** WHEN a booker chooses to pay an awaiting-EFT booking by card, the Worker shall send a signed PayFast form for the order total.
- **E03-REQ-20 — EFT payment:** WHEN a finance user records an EFT with bank date, amount, reference and reason, `record_eft_payment` shall call `apply_payment` with method `eft`.
- **E03-REQ-21 — Finance only:** IF a caller without the finance role calls `record_eft_payment`, THEN the function shall raise `FORBIDDEN`.
- **E03-REQ-22 — Reason required:** IF a finance user records an EFT payment without a reason, THEN `record_eft_payment` shall refuse it.
- **E03-REQ-23 — Amount match:** IF the recorded EFT amount differs from the order total, THEN `record_eft_payment` shall refuse it with `AMOUNT_MISMATCH`.
- **E03-REQ-24 — Bank date:** IF the bank date is later than today in SAST, THEN `record_eft_payment` shall refuse it.
- **E03-REQ-25 — Repeat bank reference:** IF a bank reference was already applied to an order, THEN `record_eft_payment` shall not apply a second payment.
- **E03-REQ-26 — EFT audited:** WHEN `record_eft_payment` applies a payment, the database shall write an audit row naming the finance user and the reason.
- **E03-REQ-27 (OKR-5) — Unassigned tickets:** WHEN `apply_payment` marks a company order paid, the database shall issue one unassigned ticket per seat in the same transaction.
- **E03-REQ-28 — Company invoice:** WHEN the database issues a tax invoice for a company order, its snapshot shall carry the company's billing name, address and VAT number.
- **E03-REQ-29 — Paid email:** WHEN a company order becomes paid, the database shall queue an email telling the booker the booking is paid.
- **E03-REQ-30 — Paid booking page:** WHEN a company booking is paid, the booking page shall list its tickets with each ticket's delegate or "Unassigned".
- **E03-REQ-31 — Not awaiting EFT:** IF the order is not `awaiting_eft`, THEN `record_eft_payment` shall refuse it with `ORDER_NOT_PAYABLE`.
- **E03-REQ-32 — Name a delegate:** WHEN a booker names a delegate on an unassigned ticket, `assign_delegate` shall link the found-or-created delegate and keep the ticket's UUID.
- **E03-REQ-33 — Name several:** WHEN a booker names delegates on several selected unassigned tickets, the portal shall name one delegate on each selected ticket.
- **E03-REQ-34 — Name upload:** WHEN a booker uploads a CSV of delegate names and emails, the portal shall name one delegate per row on unassigned tickets.
- **E03-REQ-35 — Bad upload row:** IF an uploaded row lacks a valid name or email, THEN the portal shall name no delegate from that file and list the row.
- **E03-REQ-36 — Upload too long:** IF an upload has more rows than the booking's unassigned tickets, THEN the portal shall refuse the file.
- **E03-REQ-37 — Ticket email:** WHEN `assign_delegate` names a delegate, the database shall queue that delegate's ticket email through the outbox.
- **E03-REQ-38 — Replace a delegate:** WHEN a booker replaces a ticket's delegate, the database shall void the old ticket and issue a new ticket with a new UUID.
- **E03-REQ-39 — Replace confirmation:** WHEN a booker starts a replacement, the portal shall ask the booker to confirm that the old ticket stops working.
- **E03-REQ-40 — Assignment audited:** WHEN `assign_delegate` names or replaces a delegate, the database shall write an audit row.
- **E03-REQ-41 — Event started:** IF the event has started, THEN the database shall refuse a replacement.
- **E03-REQ-42 — Used or void ticket:** IF a ticket is checked in or void, THEN the database shall refuse to replace its delegate.
- **E03-REQ-43 — Assignment callers:** IF a caller other than the company's booker, the event team or the event's check-in staff calls `assign_delegate`, THEN it shall raise `FORBIDDEN`.
- **E03-REQ-44 — Replaced ticket shown void:** WHEN a ticket is voided by replacement, its ticket page shall show the ticket as void.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | A booker opens a company account and books seats against a pro-forma invoice | E03-REQ-01..04, E03-REQ-06..19 | INV-7, INV-13, INV-14, INV-15, INV-17 | OKR-1 |
| **2** | A paid company booking gets a tax invoice and unassigned tickets, by card or matched EFT | E03-REQ-20..31 | INV-2, INV-7, INV-11, INV-12, INV-16, INV-17 | OKR-1, OKR-5 |
| **3** | The booker names, uploads and replaces delegates, and each delegate gets their own ticket | E03-REQ-05, E03-REQ-32..44 | INV-7, INV-11, INV-13, INV-14 | — |

## Done when

- A booker buys 20 tickets by EFT, finance confirms the payment in the console, the booker names 20 delegates, and each delegate receives a ticket.
- Replacing a delegate voids the old ticket and issues a new one, with an audit row (`INV-11`); availability does not change.
- A pro-forma lapses on schedule and releases its seats; its `PF-` number never enters the tax series (`INV-12`).
- Confirmed payment to issued tickets (`OKR-5`) and paid ÷ created company orders (`OKR-1`) can each be read with one query.
- The per-role pgTAP suite shows a booker reads only their own company's bookings, documents and tickets (`INV-7`, gate 4).

## Boundaries

- Non-goal: credit terms beyond what `OQ-7` settles; every company booking is paid before tickets issue.
- Non-goal: refunds of company tickets (epic-refund-requests).
- Non-goal: an accounting-system export (`OQ-6`, later initiative).
- Touch point: console slice B (EFT matching at `/admin/payments`, company bookings at `/admin/bookings`); owner: epic-organiser-console, entries 6 and 7.
- Touch point: `apply_payment`, the document counter, tax invoices and the ITN handler are owned by epic-individual-registration; E03 adds the company branch, `record_eft_payment` and the pro-forma kind.
- Touch point: check-in staff call `assign_delegate` at the door (`INV-4`); owner of that screen: epic-check-in-attendance.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, sections Epic map (E03), Journeys (UJ-2), Shared nouns and seams (order lifecycle), Deferred decisions and risks (OQ-6, OQ-7, OQ-11)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-9, AD-11, AD-12, AD-13, AD-16, AD-17, AD-19, AD-20, AD-27), sections Contract index, Explicitly deferred decisions
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 2, Flow 5)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Company booker routes; left navy sidebar with the "Company" group)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- reference (read-only) — SightHost/sighthost `supabase/functions/payment-record-manual/index.ts` and `supabase/functions/proof-of-payment-verify/index.ts` (EFT recorded by staff, amount equals invoice total, payment-date bounds, reject with a note), `supabase/functions/_shared/billing/onInvoicePaid.ts` (one post-paid side-effect path)
- review — _bmad-output/conference-portal/sighthost-suggested-changes.md (gap-free counter, snapshots)

## Notes

- Decision (2026-12-14): No `prd-epic` is needed; the PRD (`UJ-2`), the spine (AD-9, AD-17, AD-19) and UX Flows 2 and 5 settle E03's behaviour. Finance-owned values (pro-forma validity, hold period, company order limit, bank details) are settings that a person loads, so `OQ-6` and `OQ-7` change data, not code.
- Decision (2026-12-14): Sliced into 3 stories in one code lane (companies migration, `apply_payment` company branch, `assign_delegate`, booker pages), built 1, 2, 3. Console slice B is two E06 entries after story 2: EFT matching, then the company bookings list.
- Decision (2026-12-14): SightHost's manual-payment pattern is a reference only: its `numeric` money, `nextval` numbering and actor-as-parameter are not adopted (AD-11, AD-13, AD-27; sighthost-suggested-changes.md items 2 and 4).
- Open question: pro-forma validity period, whether seats are held while awaiting EFT and for how long, credit terms, and B-BBEE or supplier documents for corporate buyers (`OQ-7`). Owner: Afrilink finance. Story 1 ships with settings; defaults are staging placeholders.
- Open question: EFT reference format and the matching rules finance uses (`OQ-6`). Owner: Afrilink finance.
- Open question: UX Flow 5 shows "Record part payment" when the amount differs. What does a part payment do: stay `awaiting_eft`, issue a tax invoice for the part, and when do tickets issue? Owner: Afrilink finance. Until answered, `E03-REQ-23` refuses a differing amount.
- Open question: what happens to an EFT that arrives after its pro-forma lapsed (the lifecycle has no `cancelled → paid`)? Owner: Afrilink finance.
- Open question: how does a second booker join an existing company account? Owner: Afrilink.
- Open question: does the replaced delegate receive an email saying their ticket was cancelled? Owner: Afrilink event team.
- Open question: maximum tickets per company order (`OQ-11`); the limit is a setting.
- Assumption: The EFT reference is the pro-forma number (`PF-NNNNNN`) until finance answers `OQ-6`.
- Assumption: Until the part-payment question is answered, `record_eft_payment` accepts only the full order total (`E03-REQ-23`); SightHost enforces the same rule.
- Assumption: A booking's line prices are fixed when the pro-forma is issued, so an early-bird window that ends while the booking awaits EFT does not change the amount due.
- Assumption: The CSV name upload has columns first name, last name, email and ticket type, and fills unassigned tickets of that type in order.
- Assumption: The company VAT number is optional, because a buyer that is not a VAT vendor has none (AD-12).
- Assumption: No `ux-epic` or `arch-epic` is written for E03; Flows 2 and 5 and the spine settle screens and contracts, and the build plan fixes columns and signatures (spine Explicitly deferred decisions).
