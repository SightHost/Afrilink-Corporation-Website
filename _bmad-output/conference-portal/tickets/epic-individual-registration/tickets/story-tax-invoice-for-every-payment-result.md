---
title: "The buyer receives a tax invoice for every payment, numbered without gaps"
ticket: 3
status: built
interactive: true
review: "medium"
baseline_revision: "d2db282f5bfd37383a4896c70b4797b53f6215cb"
---

# Result: tax invoice for every payment

Every payment now issues one tax invoice in the payment's own database transaction. The Worker renders the invoice to a PDF once, stores it in the private `documents` bucket, and the database queues the buyer's email with a signed link. Checkout asks for a billing address above R 5 000,00 and shows the invoice link on the result page.

## What was built

- **Database** `supabase/migrations/20261217000000_e02_documents.sql`: tables `document_counters`, `documents` (immutable snapshot), `document_renders` (render outcome, written once); `orders.billing_address`, `orders.buyer_vat_number`; `issue_tax_invoice` called by `apply_payment`; billing rules in `submit_checkout_details`; `can_read_document` used by the table policies and the storage policy; render RPCs `pending_document_renders`, `record_document_stored`, `record_document_refused`; `admin_ops_status` lists refused invoices.
- **Worker**: render job `worker/jobs/render-documents.js` (run after each payment notice and by the one-minute schedule, before the outbox drain, with its own time limit); `GET /api/documents/:id` (`worker/routes/documents.js`); `documents` signed-link handler (`worker/routes/links.js`); `GET /api/orders/:id/invoice?key=` (`worker/routes/public.js`) with the receipt key from the pay step (`worker/lib/receipt-key.js`); email template `tax-invoice`; console warning `INVOICE_RENDER_REFUSED`; brand fonts bundled through a `wrangler.jsonc` `rules` entry (`worker/pdf/fonts.js`).
- **Screens**: `DocumentLink` (`src/ui/domain/DocumentLink.jsx`); billing address and VAT number fields on "Your details" (`src/views/EventCheckoutPage.jsx`, `src/views/checkout/cart.js`); invoice link on the result page (`src/views/EventCheckoutResultPage.jsx`).
- **Demo mode**: same billing address rule (`worker/demo/store.js`). The demo makes no PDFs and shows no invoice link.
- **Docs**: `docs/EVENTS_SETUP.md`, section "Tax invoices".

## Rulings

- **Ruling:** an expired signed link answers `403 LINK_EXPIRED`, not 410. The F0 link contract and its tests fix 403, and the story forbids a change to that contract. The story's verification row for E02-REQ-45/46 is out of date.
- **Ruling:** the result page shows the invoice link only in the browser that paid. The pay step returns a receipt key (24 hours, kept in `sessionStorage`). Every named delegate knows the order id, and the invoice carries the buyer's billing details, so the order id alone must not open it. Other browsers see "We email the tax invoice to the buyer as soon as it is ready."
- **Ruling:** render bookkeeping is in `document_renders`, so a `documents` row never changes after issue. A refused invoice is not retried, because its snapshot cannot change; the correction is an E04 credit note and reissue.
- **Ruling:** a missing supplier setting never fails a payment. The invoice is issued, the render is refused, and the console warns.
- **Ruling:** billing address shape `{line1, line2?, city, postal_code}`; South African VAT number `^4[0-9]{9}$`; the address is required when `amount_cents > 500000`. No buyer company-name field (not in scope).
- **Ruling:** finance and the event team may read every document (same as the payments policy); admin alone may not.
- **Ruling:** the gapless test runs 20 payments in sequence in one transaction, with 6 rolled back as subtransactions. It does not run concurrent sessions (see Review).

## Verification & AC Proof

Commands run after the last edit: `npm run lint` (exit 0), `npm test` (exit 0: Workers suite 18 files / 349 tests; UI suite 18 files / 284 tests), `npm run guards` (exit 0), `npm run test:guards` (exit 0, 92 pass), `npx wrangler deploy --dry-run` (bundles; both `.ttf` files emitted as Data modules; gzip 1062 KiB). Live check on `npm run demo` (port 8790): pay without address → 400 `BILLING_ADDRESS_REQUIRED`; bad VAT number → 400 `INVALID_BILLING_DETAILS`; with address → 200; approve → order `paid`.

**pgTAP was NOT run**: this machine has no Docker. `supabase/tests/*.sql` run only in the CI `pgtap` job. Every row below that cites pgTAP is NOT VERIFIED until CI runs.

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
|---|---|---|---|
| E02-REQ-35 | `supabase/migrations/20261217000000_e02_documents.sql:396` (`apply_payment` calls `issue_tax_invoice`) | `worker/routes/documents.test.js` "issues INV-000001 with the payment"; pgTAP `e02_documents_test.sql` | Vitest pass (fake backend). pgTAP NOT VERIFIED |
| E02-REQ-36 | `…e02_documents.sql:208` (counter row update), `:246` (number) | Vitest "numbers the next payment INV-000002"; pgTAP "14 consecutive numbers" (20 payments, 6 rolled back, sequential) | Vitest pass. pgTAP NOT VERIFIED. Concurrent sessions NOT VERIFIED |
| E02-REQ-37 | `…e02_documents.sql:242` (snapshot insert) | Vitest snapshot test; pgTAP "the invoice is as it was issued" | Vitest pass. pgTAP NOT VERIFIED |
| E02-REQ-38 | `…e02_documents.sql:118` (`documents_immutable` triggers), `:749` (grants) | pgTAP update/delete/truncate as owner, `service_role`, `authenticated` | NOT VERIFIED (pgTAP only) |
| E02-REQ-39 | `…e02_documents.sql:350`, `:396` (rate at payment time passed to the invoice) | pgTAP "a rate that starts tomorrow does not apply to a payment today" | NOT VERIFIED (pgTAP only) |
| E02-REQ-40 | `…e02_documents.sql:501`; `src/views/checkout/cart.js:139`; `src/views/EventCheckoutPage.jsx:497` | Vitest "requires a billing address at R 5 000,01", "does not ask at exactly R 5 000,00"; UI test "above R 5 000,00 the billing address is required"; demo live check | Pass; live 400 `BILLING_ADDRESS_REQUIRED` |
| E02-REQ-41 | `…e02_documents.sql:264`; `worker/pdf/tax-invoice.js` | Vitest "puts the address and VAT number on the invoice"; sample PDF rendered with the brand fonts and read | Pass; PDF shows "Buyer VAT number: 4123456789" |
| E02-REQ-42 | `worker/jobs/render-documents.js:86`; `…e02_documents.sql:659` | Vitest "renders once", "keeps the stored file on a duplicate upload", "retries after a storage failure" | Pass |
| E02-REQ-43 | `worker/pdf/tax-invoice.js:25` (`missingTaxFields`); `worker/jobs/render-documents.js:96` | Vitest "stores no PDF when the supplier VAT number is missing" | Pass |
| E02-REQ-44 | `worker/routes/admin/ops-status.js` (`INVOICE_RENDER_REFUSED`); `…e02_documents.sql:725` | Same Vitest test (console status names INV-000001); `ops-status.test.js` | Pass |
| E02-REQ-45 | `…e02_documents.sql:669` (outbox row, `dedupe_key`); `worker/email/templates/tax-invoice.js` | Vitest "emails the buyer one signed link"; pgTAP "queued one tax-invoice email" | Vitest pass. pgTAP NOT VERIFIED. Staging run NOT VERIFIED |
| E02-REQ-46 | `worker/routes/links.js` (`documents` handler); `worker/jobs/render-documents.js:117` | Vitest "opens the PDF without sign-in", expired and tampered links | Pass: PDF 200; expired 403 `LINK_EXPIRED` (see Rulings); tampered 403 |
| E02-REQ-47 | `worker/routes/documents.js:20` | Vitest buyer and finance get `{url, expiresIn: 60}` | Pass. Real Storage signed URL under the policy NOT VERIFIED |
| E02-REQ-48 | `worker/routes/documents.js`; `…e02_documents.sql:137` (`can_read_document`) | Vitest other delegate 403, unknown id 403, no session 401; pgTAP per-role checks | Vitest pass. pgTAP NOT VERIFIED |
| E02-REQ-49 | `src/views/EventCheckoutResultPage.jsx:62`; `worker/routes/public.js:149` | UI tests "a DocumentLink to the tax invoice PDF", pending, unavailable, no key; Vitest `/api/orders/:id/invoice` | Pass, for the browser that paid (see Rulings) |
| INV-7 | `…e02_documents.sql:137`, `:154`, `:171` | Vitest `/api/documents/:id` per user; pgTAP per-role matrix | Vitest pass. pgTAP NOT VERIFIED |
| INV-8 | `worker/lib/receipt-key.js`; `worker/routes/documents.js` (user session only); guard allowlist | `npm run guards`; Vitest "a receipt key cannot be replayed as a document link" | Pass |
| INV-12 | `…e02_documents.sql:41`, `:208` | As E02-REQ-36 | Vitest pass. pgTAP NOT VERIFIED. Concurrent sessions NOT VERIFIED |
| INV-16 | `…e02_documents.sql:118-131` | As E02-REQ-38 | NOT VERIFIED (pgTAP only) |
| INV-17 | `…e02_documents.sql:222-240` (integer cents, sum of tickets) | Vitest totals; pgTAP "the invoice VAT is the sum of its tickets' VAT" | Vitest pass. pgTAP NOT VERIFIED |

Other NOT VERIFIED items: the checkout screens in a real browser; a staging sandbox order end to end (the story's `Verify` line); the error shape real Supabase Storage returns for a duplicate upload; the `cache-control` header Storage serves for the signed URL.

## Review

Level `medium`, run on the session model: three fresh reviewers in parallel (database; Worker; screens plus the contracts that cross groups). Each `Checked:` list covered its assignment. Verdict: no blocking defect.

Fixed after review:
- The render job had no time limit and ran before the email drain. It now stops taking invoices at its deadline (10 s on the schedule, 8 s after a payment), and the drain after a payment gets the time that is left.
- `/api/orders/:id/invoice` answered `pending` for a refused invoice. It now answers `unavailable`, and the result page stops asking.
- PDFs are uploaded with `cacheControl: '0'`.
- The hint under the optional address fields now says that a partly filled address must be complete.
- `lpad` would cut invoice numbers above 999999 short. The number now grows past six digits.
- pgTAP helpers now carry explicit `grant execute`, and the insert test casts to `jsonb`.
- `formatFileSize` no longer prints "1000 kB".
- Tests added: poll limit, refused invoice, old saved cart, partial address, render deadline.

Open, for a human decision:
- **Gate not met as written:** the story and pre-ship gate 2 ask for a pgTAP test with concurrent transactions. The test is sequential with rollbacks. By reading, the counter row lock makes concurrent payments queue. A two-session check needs a CI script or `dblink`.
- **Placeholder supplier details render:** the seeded `supplier_details` values are not empty, so an invoice issued before they are replaced is numbered, immutable and emailed with placeholder text. Replace the setting before the first real sale.
- **Deploy window:** an order above R 5 000,00 that passed "Your details" before this migration and is paid after it has no billing address. Its invoice is refused and not retried. Deploy when no checkout is open, then check the console for refused invoices.

Not fixed (low; recorded):
- An invoice whose render keeps failing (not refused) shows only in logs; the console has no "waiting too long" count.
- The render job's heartbeat uses one name for the scheduled run and the after-payment run; nothing reads it yet.
- Payments applied before this migration get no invoice (no backfill). The repository cannot show whether a hosted database holds such rows.

Rejected findings:
- "Expired link should answer 410": rejected, the F0 contract fixes 403 (Ruling).
- "Result page should show the link in any browser": rejected, privacy (Ruling).
- "Demo should show the invoice link": rejected, the demo makes no PDFs by design (`docs/DEMO.md`); the code comment now says so.
