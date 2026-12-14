---
id: 6
type: story
title: "Finance finds a booking awaiting EFT and marks it paid"
parent: epic-organiser-console
covers: ["E06-REQ-28", "E06-REQ-29", "E06-REQ-30", "E06-REQ-31", "E06-REQ-32", "E06-REQ-33", "E06-REQ-34", "E06-REQ-35"]
okrs: ["OKR-4"]
invariants: ["INV-2", "INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [1, "5.2"]
refined: true
hitl: false
risk: high
---

# Finance finds a booking awaiting EFT and marks it paid

## Description

Console slice B, part 1 (UX Flow 5): `/admin/payments`, under the "Money" group of the `AdminShell` left navy sidebar, lists company bookings awaiting EFT. A finance user searches the bank reference, opens the booking, presses "Mark as paid", enters the bank date (`DatePicker`), amount and reason in a `ConfirmDialog`, and the console records it through `record_eft_payment` (epic-company-bulk-booking story 2), so EFT matching needs no SQL (`OKR-4`).

## Requirements

- **E06-REQ-28 — Awaiting EFT list:** WHEN a finance user opens Payments, the console shall list bookings awaiting EFT with reference, company, amount and pro-forma date.
- **E06-REQ-29 — Days awaiting:** The Payments list shall show the business days each booking has awaited EFT.
- **E06-REQ-30 — Payment search:** WHEN a finance user searches Payments by reference, company or amount, the console shall list only matching bookings.
- **E06-REQ-31 — Mark as paid:** WHEN a finance user confirms "Mark as paid" with bank date, amount, reference and reason, the console shall record the payment through `record_eft_payment`.
- **E06-REQ-32 — Amount warning:** IF the entered amount differs from the pro-forma total, THEN the console shall show a warning naming both amounts.
- **E06-REQ-33 — Payment reason required:** IF a finance user confirms "Mark as paid" without a reason, THEN the console shall refuse the action.
- **E06-REQ-34 — Paid result:** WHEN an EFT payment is recorded, the console shall show the booking as paid with its tax invoice link.
- **E06-REQ-35 — Finance pages:** IF a user without the finance role opens Payments, THEN the console shall show the permission-denied page.

## Invariants & Boundaries

- Binding invariants: `INV-2` (proof of payment), `INV-7` (roles in data), `INV-11` (audit), `INV-13`, `INV-14`, `INV-15`
- Must not change: `record_eft_payment` and `apply_payment` (epic-company-bulk-booking, epic-individual-registration); the console calls them and writes nothing itself (AD-8).
- Must not change: the `AdminShell` left navy sidebar and its role-filtered items (EXPERIENCE.md Navigation chrome).
- Out of this story: part payments (epic-company-bulk-booking Open question); the console's company bookings list (entry 7).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E06-REQ-28, E06-REQ-29 | Three bookings awaiting EFT, one 4 business days old | Rows with reference, company, amount, pro-forma date; "4 days" on the old one | UI test |
| E06-REQ-30 | Search "PF-000012", then "Mining", then "45000" | Only matching rows; "No bookings match these filters." when none | UI test |
| E06-REQ-31, E06-REQ-34 | Mark as paid with bank date, exact amount, reference, reason | Booking "Paid" `StatusPill`; tax invoice `DocumentLink`; audit row names the finance user | UI test + staging run |
| E06-REQ-32 | Amount R 1,00 below the total | `Alert` naming both amounts; the payment is not recorded (`AMOUNT_MISMATCH`) | UI test |
| E06-REQ-33 | Empty reason | Dialog refuses; nothing recorded | UI test |
| E06-REQ-35 | Event team user without finance opens `/admin/payments` | "Payments" hidden in the sidebar; direct URL shows the permission-denied page | UI test |
| INV-7 | Event team user calls the payments API | `FORBIDDEN` from `record_eft_payment` | Vitest |

Verify: On staging, a finance user finds a booking by its `PF-` reference and marks it paid with a reason and no SQL; the booking reads paid with its tax invoice link, and an audit row names the finance user.

## References

- parent — _bmad-output/conference-portal/tickets/epic-organiser-console/epic-organiser-console.md, section Requirements
- epic — _bmad-output/conference-portal/tickets/epic-company-bulk-booking/epic-company-bulk-booking.md, section Requirements (E03-REQ-20..31)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 5)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/admin/payments`; Navigation chrome: AdminShell left navy sidebar, "Money" group)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions, Copyable values, Money)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-7, AD-9, AD-20, AD-27)

## Notes

- Open question: Flow 5's "Record part payment" button; until finance answers, the warning shows and `record_eft_payment` refuses the differing amount (epic-company-bulk-booking Notes).
- High-risk extra check: mark the same booking paid from two finance sessions at once; confirm one payment and one tax invoice, and the second dialog shows the booking already paid.
