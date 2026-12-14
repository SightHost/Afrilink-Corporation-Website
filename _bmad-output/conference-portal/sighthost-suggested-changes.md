# Suggested changes for SightHost (from the Afrilink Conference Portal review)

**Date:** 2026-12-14
**Reviewed:** `SightHost/sighthost` at commit `ec62d32`; read-only, nothing changed there.
**Why:** The conference portal reuses SightHost's PayFast webhook and billing patterns (decision on the conference portal's E02 epic). Comparing the two code bases showed where SightHost could be hardened. Each item says what was seen and where. Items marked **Check** need someone to confirm the behaviour before acting.

## 1. Add PayFast's validate postback to the ITN handler

- **Seen:** `supabase/functions/payfast-webhook/index.ts` checks the signature (line ~885), the merchant ID (~892) and the amount (~1033). It never posts the notice back to PayFast's `/eng/query/validate` endpoint. The source-IP check is logging only (~57).
- **Risk:** if the passphrase leaks, a forged notice with a correct signature, merchant ID and amount marks an invoice paid. Nothing asks PayFast whether the payment happened. The source-IP check would flag it, but it does not block.
- **Suggest:** after the signature, merchant and amount checks pass, POST the received fields to `https://www.payfast.co.za/eng/query/validate` (sandbox host in sandbox mode) and accept only a `VALID` response. On a network failure, return a non-200 so PayFast retries; the raw event row is already stored. The Afrilink repo's `worker/payfast.js` (`validateItn`) has a working version to copy.

## 2. Make invoice and credit-note numbers gap-free, or document the gaps

- **Seen:** `next_invoice_number()` and `next_credit_note_number()` take `nextval()` from Postgres sequences (`20260429120000_initial_schema.sql:195-200`, `20260430194409_admin_console_helpers.sql:35-43`).
- **Risk:** `nextval()` is not rolled back. Any transaction that takes a number and then fails leaves a permanent gap in the INV- or CN- series. SARS expects serially numbered tax invoices, and auditors ask about gaps.
- **Suggest:** issue tax-document numbers from a counter row locked with `SELECT … FOR UPDATE` inside the issuing transaction, so a rollback returns the number. This is AD-11 in the conference portal's architecture. Keep plain sequences for quotations (QUO-), where gaps do not matter. At the very least, log each gap with its cause.

## 3. Keep the PayFast IP list somewhere it can change without a deploy

- **Seen:** `PAYFAST_IP_RANGES` is hard-coded, with a note to revalidate quarterly. `13.245.74.0/24` was added after real ITNs arrived from PayFast's AWS Cape Town (af-south-1) deployment, which is not in PayFast's published list.
- **Suggest:** move the ranges into a settings table or an environment variable, and raise the existing billing alert whenever a notice with a valid signature arrives from an unlisted IP. A new PayFast range then shows up the same day instead of at the next quarterly review.

## 4. Check that issued invoices cannot change after issue

- **Seen:** the invoice PDF is rendered in the browser from the current invoice and invoice-line rows (`portal/src/domains/billing/components/InvoicePdfDocument.tsx`).
- **Check:** if an issued invoice's rows, or the customer's billing details, can still be edited, then a later download shows different content from the original. The VAT Act requires an issued tax invoice to stay as issued; corrections go through a credit note.
- **Suggest:** if they can change, store an immutable snapshot (customer details, lines, VAT, totals) when the invoice is issued, and render the PDF from that snapshot. This is INV-16 and AD-12 in the conference portal. Alternatively, block updates to issued invoices with a trigger.

## 5. Count IPv6 sources as unknown, not as "not PayFast"

- **Seen:** `isPayFastSourceIp` returns `false` for any IPv6 address (`index.ts` ~99).
- **Suggest:** record IPv6 sources as `null` (unknown) rather than `false`, so the health view does not report a real PayFast ITN over IPv6 as coming from outside PayFast. This is a minor change to forensic data only.

## What SightHost already does that the conference portal copies

- It stores every raw ITN before any check (`payfast_webhook_event`).
- It derives an idempotency key from the payment, so PayFast retries never send a second email.
- It handles `REVERSED` notices and chargebacks against the original payment.
- It records the source IP for forensics. The conference portal adds this beside its hard IP check, and includes the `13.245.74.0/24` range seen above.
