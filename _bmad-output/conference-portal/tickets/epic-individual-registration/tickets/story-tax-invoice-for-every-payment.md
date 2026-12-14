---
id: 3
type: story
title: "The buyer receives a tax invoice for every payment, numbered without gaps"
parent: epic-individual-registration
covers: ["E02-REQ-35", "E02-REQ-36", "E02-REQ-37", "E02-REQ-38", "E02-REQ-39", "E02-REQ-40", "E02-REQ-41", "E02-REQ-42", "E02-REQ-43", "E02-REQ-44", "E02-REQ-45", "E02-REQ-46", "E02-REQ-47", "E02-REQ-48", "E02-REQ-49"]
okrs: []
invariants: ["INV-7", "INV-8", "INV-12", "INV-16", "INV-17"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md"]
after: [1, "1.3"]
refined: true
hitl: true
risk: high
---

# The buyer receives a tax invoice for every payment, numbered without gaps

## Description

`apply_payment` issues an immutable tax invoice from the one gapless counter in the same transaction as the payment; a Worker cron job renders the PDF once with pdf-lib, stores it in the private bucket, and the buyer gets a 90-day signed link by email and on the result page. Afrilink finance supplies the supplier name, address and VAT number (`OQ-6`), which a person loads into the settings table before production sales.

## Requirements

- **E02-REQ-35 — Invoice per payment:** WHEN `apply_payment` applies a payment, the database shall issue one tax invoice in the same transaction.
- **E02-REQ-36 — Gapless number:** The database shall number each tax invoice `INV-NNNNNN` from the one counter shared with credit notes.
- **E02-REQ-37 — Invoice snapshot:** WHEN the database issues a tax invoice, it shall store supplier, buyer, lines, VAT and totals in the document row.
- **E02-REQ-38 — Invoice never changed:** IF any caller updates or deletes an issued tax invoice row, THEN the database shall refuse the change.
- **E02-REQ-39 — VAT rate:** The database shall take the VAT rate from the `tax_rates` row in effect at the payment time.
- **E02-REQ-40 — Billing address:** IF an order total exceeds R5,000, THEN checkout shall require the buyer's billing address.
- **E02-REQ-41 — Buyer VAT number:** WHERE the buyer gives a VAT number, the tax invoice shall show it.
- **E02-REQ-42 — Render once:** WHEN a tax invoice has no stored PDF, the Worker render job shall render it from the snapshot and store it once.
- **E02-REQ-43 — Missing tax field:** IF a snapshot lacks a field a South African tax invoice requires, THEN the render job shall not store a PDF.
- **E02-REQ-44 — Render warning:** WHEN the render job refuses a snapshot, the console shall show a warning naming the invoice.
- **E02-REQ-45 — Invoice email:** WHEN a tax invoice PDF is stored, the database shall queue an email to the buyer with a signed invoice link.
- **E02-REQ-46 — Signed invoice link:** The signed invoice link shall open the PDF without sign-in for 90 days.
- **E02-REQ-47 — Signed-in document access:** WHEN a signed-in user requests a document they may read, the Worker shall return a short-lived signed URL.
- **E02-REQ-48 — Others' documents:** IF a user requests a document they may not read, THEN the Worker shall refuse it.
- **E02-REQ-49 — Result page invoice:** WHEN an order is paid, the checkout result page shall show a link to its tax invoice.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-8` (secrets server-side), `INV-12` (invoice numbering), `INV-16` (tax documents never change), `INV-17` (cents, VAT-inclusive)
- Must not change: the signed-link format and purpose prefix owned by F0 (`F0-REQ-22`); emails never attach the PDF (AD-12).
- Out of this story: pro-formas (E03) and credit notes (E04), which reuse this counter and document table.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-35, E02-REQ-36 | 20 payments applied in concurrent transactions, some rolled back | Committed invoices numbered with no gaps | pgTAP gate 2 |
| E02-REQ-37, E02-REQ-38 | Edit the delegate, then `update documents` as each role | Snapshot unchanged; update refused | pgTAP |
| E02-REQ-39 | `tax_rates` row effective tomorrow at a new rate | Today's invoice uses today's rate | pgTAP |
| E02-REQ-40, E02-REQ-41 | Order of R 5 000,01; buyer gives a VAT number | Checkout requires address; invoice shows address and VAT number | UI test + Vitest |
| E02-REQ-42 | Render job runs twice | One stored PDF; second run writes nothing | Vitest |
| E02-REQ-43, E02-REQ-44 | Supplier VAT number missing from settings | No PDF stored; console warning names the invoice | Vitest |
| E02-REQ-45, E02-REQ-46 | PDF stored; link opened, then with `exp` past or `sig` changed | One outbox row; PDF opens; expired 410, tampered 403 | Vitest + staging run |
| E02-REQ-47, E02-REQ-48 | Buyer and another delegate request `/api/documents/:id` | Buyer gets a signed URL; other user refused | Vitest + pgTAP |
| E02-REQ-49 | Result page of a paid order | Invoice `DocumentLink` shown | UI test |

Verify: On staging, a paid sandbox order emails the buyer a signed link that opens a PDF tax invoice numbered `INV-NNNNNN`, and the concurrent-issue pgTAP test shows no gaps.

## References

- parent — _bmad-output/conference-portal/tickets/epic-individual-registration/epic-individual-registration.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 1, step 7)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Document links, Money)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-9, AD-11, AD-12, AD-13, AD-15), section Contract index
- spike — branch `worktree-agent-a569b1fcd6621579e`: `spikes/pdf/README.md` (S3 result), `worker/pdf/tax-invoice.js` (`assertTaxFields` guard), `worker/pdf/money.js` (`vatFromGross`), `worker/pdf/signed-link.js`

## Notes

- Open question: Afrilink's VAT number, registered name and address (`OQ-6`). Staging runs with placeholder supplier details; production sales need the real ones.
- Decision (2026-12-14): The S3 spike confirmed AD-12 (pdf-lib in the Worker); SightHost's `@react-pdf/renderer` and its `nextval` numbering are not used.
- High-risk extra check: after the restore drill (F0 story 8), confirm the restored documents bucket holds every stored invoice PDF.
