---
id: 1
type: story
title: "A booker opens a company account and books seats against a pro-forma invoice"
parent: epic-company-bulk-booking
covers: ["E03-REQ-01", "E03-REQ-02", "E03-REQ-03", "E03-REQ-04", "E03-REQ-06", "E03-REQ-07", "E03-REQ-08", "E03-REQ-09", "E03-REQ-10", "E03-REQ-11", "E03-REQ-12", "E03-REQ-13", "E03-REQ-14", "E03-REQ-15", "E03-REQ-16", "E03-REQ-17", "E03-REQ-18", "E03-REQ-19"]
okrs: ["OKR-1"]
invariants: ["INV-7", "INV-13", "INV-14", "INV-15", "INV-17"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: ["3.1", "3.3"]
refined: true
hitl: true
risk: high
---

# A booker opens a company account and books seats against a pro-forma invoice

## Description

The tracer path for company sales: a signed-in user registers a company and becomes its booker, books seats across one or more ticket types under `/account/company/bookings/new`, and receives a `PF-` numbered pro-forma with EFT details, or pays it by card through the existing PayFast hand-off. A pg_cron job lapses unpaid pro-formas and releases their seats. A person loads the settings Afrilink finance supplies (`OQ-6`, `OQ-7`): bank details, pro-forma validity, pro-forma hold period and company order limit.

## Requirements

- **E03-REQ-01 — Company sign-up:** WHEN a signed-in user registers a company with billing name and billing address, the database shall create the company and make that user its booker.
- **E03-REQ-02 — Company VAT number:** WHERE a company gives a VAT number, the database shall store it on the company.
- **E03-REQ-03 — Bot check:** IF the Turnstile token fails server verification, THEN the Worker shall not create the company.
- **E03-REQ-04 — Own company only:** IF a company booker reads another company's bookings or documents, THEN the database shall return none of those rows.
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

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-13` (universal components), `INV-14` (accessibility), `INV-15` (SAST), `INV-17` (cents, VAT-inclusive)
- Must not change: availability stays capacity minus non-void tickets minus live holds (AD-19); individual checkout's 30-minute hold and order limit are untouched; `PF-` numbers never draw from the tax counter (AD-11).
- Must not change: the booker pages live in `apps/account` under the left navy sidebar's "Company" group (EXPERIENCE.md Information architecture); no horizontal portal nav.
- Out of this story: applying payments and issuing tickets (story 2), naming delegates (story 3), the finance EFT screen (epic-organiser-console entry 6).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-01, E03-REQ-02 | Signed-in user registers "Mining Co" with address and VAT number | Company row with VAT number; caller is its booker; audit row | pgTAP + UI test |
| E03-REQ-03 | Company sign-up with a failing Turnstile token | No company created; error envelope | Vitest |
| E03-REQ-04 | Booker of company A selects company B's orders and documents | Zero rows | pgTAP gate 4 |
| E03-REQ-06, E03-REQ-07 | Book 15 delegate (early-bird window open) and 5 VIP seats | `awaiting_eft` order, two lines, early-bird price on line 1 | pgTAP |
| E03-REQ-08 | Quantity one above the company order limit setting | Refused; no order | pgTAP |
| E03-REQ-09 | Quantity above availability | `SOLD_OUT`; no order | pgTAP |
| E03-REQ-10 | Hold period 7 days, then 0 | Seats held for 7 days; with 0, no seat hold rows | pgTAP |
| E03-REQ-11, E03-REQ-13 | Two bookings, one rolled back | `PF-` numbers from their own series; snapshot holds company, lines, VAT, total, due date; tax counter unchanged | pgTAP |
| E03-REQ-12, E03-REQ-14 | Render job runs twice on a new pro-forma | One stored PDF reading "This is not a tax invoice" | Vitest |
| E03-REQ-15 | PDF stored | One outbox row to the booker with a signed link that opens the PDF | Vitest |
| E03-REQ-16 | Open an awaiting-EFT booking | `EftDetailsCard` with bank details, mono reference and amount, copy buttons; "Awaiting EFT" `StatusPill` | UI test |
| E03-REQ-17 | Validity period passes unpaid | Order `cancelled`; seat holds released; "Cancelled" pill | pgTAP + UI test |
| E03-REQ-18 | "Request a new pro-forma" on the cancelled booking | New `awaiting_eft` booking with the same lines and a new `PF-` number | UI test + pgTAP |
| E03-REQ-19 | "Pay by card" on an awaiting-EFT booking | Signed PayFast form for the order total | Vitest |
| OKR-1 | Count company orders created and paid for an event | One query returns both counts | pgTAP |

Verify: On staging, a booker registers a company, books 15 delegate and 5 VIP seats, receives a pro-forma email whose signed link opens a `PF-` numbered PDF marked "not a tax invoice", and the booking page shows the EFT reference and amount.

## References

- parent — _bmad-output/conference-portal/tickets/epic-company-bulk-booking/epic-company-bulk-booking.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 2, steps 1-3 and the lapse failure)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Company booker routes; left navy sidebar with the "Company" group)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-inventory (Stepper, TicketTypeOption, NumberField, OrderSummary pro-forma mode, EftDetailsCard, DocumentLink)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-11, AD-12, AD-13, AD-15, AD-19, AD-23), section Contract index (Company functions, Seat holds, Document numbering)

## Notes

- Open question: pro-forma validity, seat hold while awaiting EFT, credit terms, B-BBEE documents (`OQ-7`), and the EFT reference format (`OQ-6`). Staging runs with placeholder settings; production needs finance's values.
- Assumption: The EFT reference shown is the pro-forma number until finance answers `OQ-6` (epic Notes).
- Person step: load Afrilink's bank details, pro-forma validity days, pro-forma hold days and the company order limit into the settings table on staging and production.
- High-risk extra check: book the last 20 seats of a type as a company while a card checkout holds 5 of them; confirm the second order is refused with `SOLD_OUT` and no seat is double-held.
