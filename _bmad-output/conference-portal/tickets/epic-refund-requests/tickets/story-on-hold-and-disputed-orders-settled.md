---
id: 3
type: story
title: "On-hold orders are refunded and disputed orders are settled, each with a credit note where money went back"
parent: epic-refund-requests
covers: ["E04-REQ-44", "E04-REQ-45", "E04-REQ-46", "E04-REQ-47", "E04-REQ-48"]
okrs: []
invariants: ["INV-2", "INV-7", "INV-11", "INV-12", "INV-16"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [2, "3.4"]
refined: false
hitl: false
risk: high
---

# On-hold orders are refunded and disputed orders are settled, each with a credit note where money went back

## Description

The two order states E02 leaves for a later decision close through story 2's path. The event team refunds an on-hold order (`INV-3`), which records an approved refund request that finance pays; its credit note reverses the invoice lines because an on-hold order has no tickets (AD-9). Finance accepts a PayFast reversal, which records a refund with method `reversal`, voids the tickets and issues a credit note without calling PayFast, or resolves the dispute in Afrilink's favour back to `paid`.

## Requirements

- **E04-REQ-44 — Refund an on-hold order:** WHEN an event team user refunds an on-hold order with a reason, the database shall record an approved refund request for the order.
- **E04-REQ-45 — On-hold credit note:** WHEN a refund of an on-hold order is recorded, the credit note shall reverse the lines of the order's tax invoice.
- **E04-REQ-46 — Accept a reversal:** WHEN a finance user accepts a disputed order's reversal with a reason, `record_refund` shall record it with method `reversal` and send no money.
- **E04-REQ-47 — Resolve a dispute:** WHEN a finance user resolves a disputed order in Afrilink's favour with a reason, the database shall return the order to `paid`.
- **E04-REQ-48 — Dispute role:** IF a caller without the finance role resolves a disputed order, THEN the database shall raise `FORBIDDEN`.

## Invariants & Boundaries

- Binding invariants: `INV-2` (proof of payment), `INV-7` (roles in data), `INV-11` (audit), `INV-12` (invoice numbering), `INV-16` (tax documents never change)
- Must not change: E02's `REVERSED` handling, which sets `disputed` and leaves tickets valid (AD-10); E06 slice A's on-hold acceptance.
- Out of this story: the console buttons for these actions (epic-organiser-console entry 10).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E04-REQ-44 | Event team refunds an on-hold order with reason "Sold out, no extra seats" | Approved refund request; audit row | pgTAP |
| E04-REQ-45 | Finance records that refund | Credit note reversing the invoice lines; order `refunded`; no tickets touched | pgTAP |
| E04-REQ-46 | Finance accepts a reversal on a disputed 2-ticket order | Both tickets void; credit note issued; order `refunded`; no Refunds API call | pgTAP + Vitest |
| E04-REQ-47 | Finance resolves another disputed order with a reason | Order `paid`; tickets unchanged; audit row | pgTAP |
| E04-REQ-48 | Event team user resolves a dispute | `FORBIDDEN` | pgTAP gate 5 |

Verify: On staging, an on-hold order refunded by the event team and paid by finance reads refunded with a credit note; a disputed order accepted by finance reads refunded with void tickets and no PayFast call; another resolved by finance reads paid.

## References

- parent — _bmad-output/conference-portal/tickets/epic-refund-requests/epic-refund-requests.md, section Requirements
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, section Shared nouns and seams (order lifecycle)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-9, AD-10, AD-11, AD-13, AD-20, AD-27)
- reference (read-only) — SightHost/sighthost `supabase/functions/payfast-webhook/index.ts` (reversal handled as a refund for staff to finish), `memory/ad16_credit_notes_manual_refunds_ticket_driven.md`

## Notes

- Unknown: is the credit note for a refunded on-hold order issued automatically (spine AD-9) or by finance by hand (SightHost AD-16)? Owner: architect with Afrilink finance. The requirements follow AD-9 until answered.
- Assumption: E04 owns `disputed → refunded` and `disputed → paid` (epic Notes).
- High-risk extra check: accept a reversal while a refund request on the same order is approved; confirm one credit note and one set of voided tickets.
