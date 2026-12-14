---
id: 2
type: story
title: "A paid company booking gets a tax invoice and unassigned tickets, by card or matched EFT"
parent: epic-company-bulk-booking
covers: ["E03-REQ-20", "E03-REQ-21", "E03-REQ-22", "E03-REQ-23", "E03-REQ-24", "E03-REQ-25", "E03-REQ-26", "E03-REQ-27", "E03-REQ-28", "E03-REQ-29", "E03-REQ-30", "E03-REQ-31"]
okrs: ["OKR-1", "OKR-5"]
invariants: ["INV-2", "INV-7", "INV-11", "INV-12", "INV-16", "INV-17"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md"]
after: [1, "3.4"]
refined: true
hitl: true
risk: high
---

# A paid company booking gets a tax invoice and unassigned tickets, by card or matched EFT

## Description

Both payment routes for a company booking go through the one `apply_payment` path (AD-9): a validated card ITN, or `record_eft_payment`, the finance-only wrapper that the EFT-matching screen calls (AD-27). Payment issues the tax invoice with the company's billing details and one unassigned ticket per seat in the same transaction, so tickets are issued the moment payment is confirmed (`OKR-5`). A person pays one company booking with the PayFast sandbox on staging.

## Requirements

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

## Invariants & Boundaries

- Binding invariants: `INV-2` (proof of payment), `INV-7` (roles in data), `INV-11` (audit), `INV-12` (invoice numbering), `INV-16` (tax documents never change), `INV-17` (cents, VAT-inclusive)
- Must not change: `apply_payment`'s idempotency on `(method, source_ref)`, its capacity check and `on_hold` rule (AD-9, AD-19), and the ITN handler's five checks (AD-10), all owned by epic-individual-registration. The company branch adds unassigned tickets only.
- Must not change: no function takes the actor as a parameter; the finance user comes from `auth.uid()` (AD-20, AD-27).
- Out of this story: the `/admin/payments` screen (epic-organiser-console entry 6), part payments (epic Open question), naming delegates (story 3).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-20, E03-REQ-26 | Finance records an EFT equal to the total with reason "FNB statement 3 Feb" | Payment `eft` confirmed; order paid; audit row with finance user id and reason | pgTAP |
| E03-REQ-21 | Event team user, booker and delegate call `record_eft_payment` | `FORBIDDEN` each time | pgTAP gate 5 |
| E03-REQ-22 | Empty reason | Refused; order stays `awaiting_eft` | pgTAP |
| E03-REQ-23 | Amount one cent below the total | `AMOUNT_MISMATCH`; no payment row | pgTAP |
| E03-REQ-24 | Bank date tomorrow (SAST) | Refused | pgTAP |
| E03-REQ-25 | Same bank reference recorded twice | One payment; second call changes nothing | pgTAP |
| E03-REQ-27 (OKR-5) | 20-seat order paid by EFT, then a 5-seat order by sandbox card ITN | 20 and 5 unassigned tickets; `payments.confirmed_at` equals the tickets' `created_at` transaction time | pgTAP + staging run |
| E03-REQ-28 | Company with VAT number pays | Tax invoice `INV-NNNNNN` snapshot carries billing name, address and VAT number | pgTAP |
| E03-REQ-29 | Order becomes paid | One "booking paid" outbox row to the booker; a repeated ITN adds none | pgTAP |
| E03-REQ-30 | Booker opens the paid booking | "Paid" `StatusPill`; `DataTable` of tickets reading "Unassigned"; tax invoice `DocumentLink` | UI test |
| E03-REQ-31 | EFT recorded on a `cancelled` and on a `paid` order | `ORDER_NOT_PAYABLE`; nothing changes | pgTAP |
| OKR-1 | Company orders created and paid for an event | One query returns paid ÷ created | pgTAP |

Verify: On staging, one company booking paid with the PayFast sandbox and one recorded as EFT by a finance user each read paid, with a company tax invoice and one unassigned ticket per seat issued in the payment's transaction.

## References

- parent — _bmad-output/conference-portal/tickets/epic-company-bulk-booking/epic-company-bulk-booking.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 2, step 4; Flow 5)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (Company booker routes; left navy sidebar)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-9, AD-11, AD-12, AD-20, AD-27), section Contract index (`apply_payment`; `record_eft_payment` wrapper)
- reference (read-only) — SightHost/sighthost `supabase/functions/payment-record-manual/index.ts` (amount equals invoice total, bank-date bounds), `supabase/functions/proof-of-payment-verify/index.ts`, `supabase/functions/_shared/billing/onInvoicePaid.ts`

## Notes

- Decision (2026-12-14): SightHost's manual payment records staff as a parameter and stores `numeric` amounts; here the actor is `auth.uid()` and amounts are integer cents (AD-13, AD-27).
- Assumption: `record_eft_payment` accepts only the full total until the part-payment question is answered (epic Open question).
- Person step: pay one company booking with the PayFast sandbox on staging.
- High-risk extra check: record the same EFT from two finance sessions at once; confirm one payment, one tax invoice and one set of tickets.
