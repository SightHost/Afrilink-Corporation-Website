---
id: 2
type: story
title: "Finance pays an approved refund, the tickets are voided and a credit note is issued"
parent: epic-refund-requests
covers: ["E04-REQ-22", "E04-REQ-23", "E04-REQ-24", "E04-REQ-25", "E04-REQ-26", "E04-REQ-27", "E04-REQ-28", "E04-REQ-29", "E04-REQ-30", "E04-REQ-31", "E04-REQ-32", "E04-REQ-33", "E04-REQ-34", "E04-REQ-35", "E04-REQ-36", "E04-REQ-37", "E04-REQ-38", "E04-REQ-39", "E04-REQ-40", "E04-REQ-41", "E04-REQ-42", "E04-REQ-43"]
okrs: ["OKR-6"]
invariants: ["INV-6", "INV-7", "INV-11", "INV-12", "INV-16", "INV-17"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md"]
after: [1, "3.3", "1.2"]
refined: false
hitl: true
risk: high
---

# Finance pays an approved refund, the tickets are voided and a credit note is issued

## Description

Finance pays an approved refund: for a PayFast payment the Worker calls the PayFast Refunds API and then `record_refund`; for a refund paid outside the portal (PayFast dashboard or EFT) finance records the method and reference. `record_refund` voids the tickets, issues a `CN-` credit note from the counter shared with tax invoices, and moves the order and payment, all in one transaction. A person runs the R5 live refund in production before sales open (gate 1).

## Requirements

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

## Invariants & Boundaries

- Binding invariants: `INV-6` (void tickets), `INV-7` (roles in data), `INV-11` (audit), `INV-12` (invoice numbering), `INV-16` (tax documents never change), `INV-17` (cents, VAT-inclusive)
- Must not change: the issued tax invoice (`INV-16`); the document counter and render job owned by epic-individual-registration; the QR payload and ticket UUID (AD-17).
- Must not change: availability, which rises by one per voided ticket through the AD-19 formula with no separate counter.
- Out of this story: the console payout screen (epic-organiser-console entry 9), on-hold and disputed orders (story 3), admission refusal of void tickets (epic-check-in-attendance).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E04-REQ-22, E04-REQ-24 | Approved request on a PayFast payment; Refunds API stub accepts | One API call for the refund amount; `record_refund` called with PayFast's reference | Vitest |
| E04-REQ-23 | Refunds API stub returns an error, then times out | Request stays approved; PayFast's message returned; no credit note | Vitest |
| E04-REQ-25 | Manual EFT refund with reference and date | Refund recorded with method and reference | pgTAP |
| E04-REQ-26, E04-REQ-27 | Event team user calls `record_refund`; finance on a requested (not approved) request | `FORBIDDEN`; refused | pgTAP gate 5 |
| E04-REQ-28 | Same refund reference twice | One credit note; second call returns the first result | pgTAP |
| E04-REQ-29, E04-REQ-42 | Refund 1 of 2 tickets | Ticket void (`voided_at` set); its pass shows "Void"; availability up by one | pgTAP + UI test |
| E04-REQ-30, E04-REQ-31, E04-REQ-32 | Ticket gross R 4 500,00 | `CN-NNNNNN` from the shared counter; line R 4 500,00 with its stored VAT; names the `INV-` number | pgTAP |
| E04-REQ-30 (gate 2) | Concurrent invoices and credit notes, some rolled back | One unbroken interleaved run | pgTAP gate 2 |
| E04-REQ-33, E04-REQ-34 | Edit the buyer, then `update documents` on the credit note | Snapshot unchanged; update refused | pgTAP |
| E04-REQ-35, E04-REQ-36, E04-REQ-38 | Refund 1 of 2 tickets, then the other | Order `partly_refunded` then `refunded`; payment partly then fully refunded | pgTAP |
| E04-REQ-37 | Refund above paid less earlier refunds | Refused | pgTAP |
| E04-REQ-39 | Any recorded refund | Audit row with finance user, method and reference | pgTAP |
| E04-REQ-40, E04-REQ-41, E04-REQ-43 | Render job runs twice | One stored PDF; one email with a signed link; order page shows the credit note `DocumentLink` | Vitest + UI test |
| OKR-6 | Request, decision and refund times | One query returns business days from request to paid | pgTAP |
| Gate 1 | R5 live purchase, then refund through the Refunds API in production | Money returned; credit note issued | Production run by a person |

Verify: On staging, a finance user records a manual refund for one ticket of a paid order: the ticket is void, a `CN-NNNNNN` credit note reverses its gross and VAT, and the order reads `partly_refunded`; in production a R5 live refund passes through the Refunds API.

## References

- parent — _bmad-output/conference-portal/tickets/epic-refund-requests/epic-refund-requests.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 3, step 4)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Document links, Money)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-11, AD-12, AD-13, AD-17, AD-19, AD-20, AD-27), sections Contract index (Refund request states, `record_refund`, credit note issue), Structural seed and operations (gates 1, 2)
- spike — _bmad-output/conference-portal/tickets/epic-foundation/tickets/spike-payfast-sandbox-itn-on-staging.md (Refunds API in sandbox; R5 live refund plan)
- reference (read-only) — SightHost/sighthost `supabase/functions/refund-record/index.ts`, `supabase/migrations/20260717155917_refund_recording_foundation.sql`

## Notes

- Unknown: does Afrilink keep the PayFast fee on a refund (`OQ-3`), and how is the kept amount shown when credit notes reverse whole tickets (AD-13)? Refine this story once it is answered.
- Decision (2026-12-14): SightHost's `refund_record` writes credit notes with zero VAT from a `nextval` sequence and takes the actor as a parameter; here credit notes carry each ticket's stored VAT, take the shared gapless counter, and read the actor from `auth.uid()`.
- Person step: run the R5 live purchase and refund in production before sales open, following the S2 spike's plan.
- High-risk extra check: after the restore drill (F0 story 8), confirm every credit note PDF is in the restored documents bucket and the restored counter continues the run.
