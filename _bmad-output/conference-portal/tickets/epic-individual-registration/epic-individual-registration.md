---
type: epic
title: "Individual registration and checkout"
parent: conference-portal
covers: ["CAP-2", "CAP-4"]
okrs: ["OKR-1", "OKR-8"]
invariants: ["INV-2", "INV-3", "INV-7", "INV-8", "INV-9", "INV-12", "INV-13", "INV-14", "INV-15", "INV-16", "INV-17"]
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

# Individual registration and checkout

## Description

A delegate buys tickets for one or more named people, with early-bird prices or a promo code, pays through PayFast's hosted page at the advertised all-inclusive price, and receives a tax invoice. Over-capacity late payments go on hold. Extends today's checkout, ITN handling and ticket email; the ITN handling is ported from SightHost's PayFast webhook. Source: PRD Epic Map `E02`; architecture AD-8..AD-13, AD-16, AD-19, AD-26.

## Outcome

Individual delegates buy named tickets without help, with checkout completion at or above 60% (`OKR-1`) and absorbed PayFast fees at or below 3.3% of revenue (`OKR-8`).

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Paid orders ÷ checkouts started, per event | Not measured | 60% | 75% | 85% | `orders` created versus `orders` reaching `paid`, per event, weekly in sales and at close | 1 |
| OKR-8 | PayFast fees absorbed (before VAT) ÷ ticket revenue | No sales | ≤ 3.3% | ≤ 2.8% | ≤ 2.3% | `payments.fee_cents` against `payments.amount_cents`, checked against PayFast statements after sales close | 1 |

## Invariants

- **INV-2 — Proof of payment:** The portal shall mark an order paid only after a validated PayFast ITN or a finance user's matched EFT payment.
- **INV-3 — Capacity hold:** IF a payment arrives for a sold-out ticket type, THEN the portal shall hold the order without tickets until the event team decides.
- **INV-7 — Roles enforced in data:** Supabase row-level security shall enforce each role's permissions on every table holding personal or payment data.
- **INV-8 — Secrets stay server-side:** The browser shall never receive the Supabase secret key, the PayFast passphrase or the Resend API key.
- **INV-9 — No personal data in QR:** The ticket QR code shall hold only the ticket identifier.
- **INV-12 — Invoice numbering:** The portal shall number tax invoices and credit notes in one unbroken sequence.
- **INV-13 — Universal components:** Every portal and corporate-site page shall build buttons, cards, form fields and date pickers from one shared library.
- **INV-14 — Accessibility:** Every page shall meet WCAG 2.2 AA and shall never show status by colour alone.
- **INV-15 — South African time:** The portal shall show and edit every date and time in SAST and store it in UTC.
- **INV-16 — Tax documents never change:** The portal shall never alter an issued tax invoice or credit note.
- **INV-17 — Money in cents, prices include VAT:** The portal shall store money in ZAR cents, with VAT and PayFast fees inside the advertised price.

## Requirements

- **E02-REQ-01 — Checkout page:** WHEN a buyer presses "Book tickets" on a published event, the portal shall open a checkout page with a four-step stepper.
- **E02-REQ-02 — Early-bird price:** Checkout shall charge a ticket type's early-bird price inside its early-bird window, and its full price outside it.
- **E02-REQ-03 — Sales window:** IF a ticket type is outside its sales window, THEN checkout shall not offer it.
- **E02-REQ-04 (OKR-1) — Seat hold:** WHEN a buyer chooses ticket quantities, the database shall create a pending order holding those seats for 30 minutes.
- **E02-REQ-05 — Availability:** The database shall compute availability as capacity minus non-void tickets minus live seat holds.
- **E02-REQ-06 — Sold out:** IF fewer seats are available than a buyer requests, THEN checkout shall refuse with `SOLD_OUT` and return to ticket choice.
- **E02-REQ-07 — Order limit:** IF a buyer requests more tickets than the individual order limit, THEN checkout shall refuse the order.
- **E02-REQ-08 — Hold timer:** While seats are held, checkout shall show the time left on the hold.
- **E02-REQ-09 — Hold expiry:** WHEN a seat hold lapses before payment, the database shall release its seats and mark the order expired.
- **E02-REQ-10 — Named delegate:** Checkout shall require a full name and email address for the delegate on each ticket.
- **E02-REQ-11 — One delegate per email:** WHEN checkout names a delegate, the database shall find or create the delegate by lower-cased, trimmed email.
- **E02-REQ-12 — No account:** Checkout shall not require the buyer to sign in.
- **E02-REQ-13 — Bot check:** IF the Turnstile token fails server verification, THEN the Worker shall not create an order.
- **E02-REQ-14 — Consent opt-in:** Checkout shall offer the buyer a future-contact consent choice that starts unselected.
- **E02-REQ-15 — Consent record:** WHEN a buyer submits checkout, the database shall append a consent row with the choice, wording version and time.
- **E02-REQ-16 — All-inclusive price:** Checkout shall charge the advertised ticket prices with no booking-fee or payment-fee line.
- **E02-REQ-17 — Order summary:** Before payment, the order summary shall show each line, the VAT included and the total.
- **E02-REQ-18 — PayFast hand-off:** WHEN a buyer confirms the order summary, the Worker shall send a signed PayFast payment form for the order total.
- **E02-REQ-19 — Raw notice first:** WHEN a PayFast ITN arrives, the Worker shall store its raw body, source IP and receive time before any check.
- **E02-REQ-20 — Five checks:** The Worker shall check each notice's signature, merchant ID, source IP, amount and validate postback before applying it.
- **E02-REQ-21 — Apply payment:** WHEN a `COMPLETE` notice passes every check, the Worker shall call `apply_payment` with the PayFast payment id and fee.
- **E02-REQ-22 — One ticket per delegate:** WHEN `apply_payment` marks an order paid, the database shall issue one ticket naming each delegate on the order.
- **E02-REQ-23 (OKR-8) — Fee stored:** `apply_payment` shall store the notice's `amount_fee` as the payment's fee in cents.
- **E02-REQ-24 — Ticket amounts stored:** WHEN the database issues a ticket, it shall store that ticket's gross and VAT amounts in cents.
- **E02-REQ-25 — Idempotent payment:** IF `apply_payment` receives a method and source reference it has applied before, THEN it shall return the earlier result unchanged.
- **E02-REQ-26 — Ticket emails:** WHEN the database issues tickets, it shall queue one ticket email to each named delegate through the outbox.
- **E02-REQ-27 — Result page:** WHEN an order is paid, the checkout result page shall show one ticket link per named delegate.
- **E02-REQ-28 — Cancelled at PayFast:** WHEN a buyer cancels at PayFast, the result page shall state that no payment was taken and keep the cart while the hold lasts.
- **E02-REQ-29 — Existing records kept:** The E02 migration shall keep every existing order and ticket UUID, and every issued QR code, working.
- **E02-REQ-30 — Apply promo code:** WHEN a buyer enters an active promo code that covers a chosen ticket type, checkout shall discount each covered ticket.
- **E02-REQ-31 — Refused promo code:** IF a promo code is unknown, expired, used up or covers no chosen ticket type, THEN checkout shall refuse it with the reason.
- **E02-REQ-32 — Discount per ticket:** The database shall apply a discount per ticket and give any remainder cent to the first tickets of the line.
- **E02-REQ-33 — Promo use recorded:** WHEN an order with a promo code is paid, the database shall record the code's use against that order.
- **E02-REQ-34 — Discount shown:** WHILE a promo code applies, the order summary shall show the discount before payment.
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
- **E02-REQ-50 — Content check fails:** IF a notice fails the signature, merchant, amount or validate check, THEN the Worker shall record the failure and return 400.
- **E02-REQ-51 — Check cannot run:** IF the DNS lookup or validate postback errors or times out, THEN the Worker shall return 500.
- **E02-REQ-52 — Source IP failure:** IF a notice passes every check except source IP, THEN the Worker shall leave the order unpaid.
- **E02-REQ-53 — Source IP alert:** WHEN a notice fails only the source-IP check, the portal shall raise a finance alert.
- **E02-REQ-54 — Accepted sources:** The source-IP check shall accept PayFast's DNS-resolved hosts and the configured ranges, including `13.245.74.0/24`.
- **E02-REQ-55 — Retries stored:** The Worker shall store every repeated notice as its own row.
- **E02-REQ-56 — No repeat emails:** IF PayFast repeats a notice, THEN the portal shall send no email a second time.
- **E02-REQ-57 — Capacity hold:** IF `apply_payment` finds no capacity for an order whose hold expired, THEN it shall set the order on hold without tickets.
- **E02-REQ-58 — Late payment with capacity:** IF a payment arrives after the hold expired and seats remain, THEN `apply_payment` shall issue the tickets.
- **E02-REQ-59 — Invoice for on-hold order:** WHEN `apply_payment` sets an order on hold, the database shall issue its tax invoice.
- **E02-REQ-60 — On-hold alert:** WHEN an order goes on hold, the portal shall raise an event-team alert.
- **E02-REQ-61 — Reversal:** WHEN a validated `REVERSED` notice arrives, the database shall set the order to `disputed`.
- **E02-REQ-62 — Reversal alert:** WHEN an order becomes disputed, the portal shall raise a finance alert.
- **E02-REQ-63 — Tickets kept on reversal:** IF a `REVERSED` notice arrives, THEN the portal shall leave the order's tickets unchanged.
- **E02-REQ-64 — Failed payment:** WHEN a validated notice reports a failed payment, the database shall set the pending order to `failed`.
- **E02-REQ-65 — Failed-payment email:** WHEN an order fails, the database shall queue one failed-payment email to the buyer.
- **E02-REQ-66 — Second payment:** IF a validated notice pays an order already paid under another PayFast payment, THEN the portal shall raise a finance alert without issuing tickets.
- **E02-REQ-67 — Notice retention:** WHEN a payment notice turns 5 years old, the database job shall redact its raw body.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1** | A delegate buys tickets for named people through PayFast, and each person receives their own ticket | E02-REQ-01..29 | INV-2, INV-7, INV-8, INV-9, INV-13, INV-14, INV-15, INV-17 | OKR-1, OKR-8 |
| **2** | Promo codes lower the price at checkout | E02-REQ-30..34 | INV-13, INV-14, INV-17 | — |
| **3** | The buyer receives a tax invoice for every payment, numbered without gaps | E02-REQ-35..49 | INV-7, INV-8, INV-12, INV-16, INV-17 | — |
| **4** | Late, failed, reversed and doubtful payments are held or flagged, never lost, and a R5 live purchase passes | E02-REQ-50..67 | INV-2, INV-3, INV-12, INV-16 | — |

## Done when

- A delegate buys two tickets for two named people with a promo code; each receives their own QR ticket and the buyer receives a tax invoice.
- A payment for a sold-out ticket type leaves the order on hold with no tickets (`INV-3`).
- Concurrent document issue leaves no gaps in the tax invoice sequence (`INV-12`, pgTAP gate 2).
- The ITN negative paths pass: forged signature, repeated notice, and a transient validate failure followed by a retry that applies the payment (gate 6).
- A sandbox purchase passes end to end on staging and a R5 live purchase passes in production (gate 1).
- Paid ÷ started orders per event (`OKR-1`) and fees ÷ revenue (`OKR-8`) can each be read with one query.

## Boundaries

- Non-goal: company bookings, pro-formas and EFT (E03).
- Non-goal: refunds and credit notes, including refunding an on-hold order (E04).
- Non-goal: sending invitations and withdrawing consent (E07); E02 only captures consent at checkout.
- Touch point: console slice A (events, ticket types with early-bird windows, promo codes, orders list, on-hold decisions); owner: epic-organiser-console.
- Touch point: `assign_delegate` is owned by E03; E02 names delegates at checkout when it issues tickets.

## References

- parent — _bmad-output/conference-portal/conference-portal.md, section Capabilities
- prd — _bmad-output/conference-portal/prd-conference-portal/prd-conference-portal.md, sections Epic map (E02), Journeys (UJ-1), Shared nouns and seams (order lifecycle)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8..AD-13, AD-16, AD-19, AD-26), sections Contract index, Structural seed and operations (pre-ship gates 1, 2, 6)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 1)
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- reference (read-only) — SightHost/sighthost `supabase/functions/payfast-webhook/index.ts`, `supabase/functions/_shared/payfast/sign.ts`, `supabase/functions/_shared/payfast/webhookMode.ts`
- spike — branch `worktree-agent-a569b1fcd6621579e`, `spikes/pdf/README.md` and `worker/pdf/tax-invoice.js`, `worker/pdf/money.js`, `worker/pdf/signed-link.js` (S3 result)

## Notes

- Open question: Afrilink's VAT number, registered name and address for invoices (`OQ-6`). Owner: Afrilink finance. Needed before production invoices; staging uses placeholders.
- Open question: maximum tickets per order for individuals (`OQ-11`); architecture default stays 10.
- Open question: promo code rules: one code per order or several; percentage or fixed-amount discount; whether a code combines with early-bird prices; whether the use limit counts orders or tickets. The spine defers these to E02's arch-epic; story 2 waits on them.
- Open question: may one individual order mix ticket types? UX Flow 1 shows one type; the order-lines model (AD-19) allows several.
- Open question: what does the buyer see and receive while an order is on hold (`INV-3`)?
- Open question: checkout terms and refund-policy wording await Afrilink's refund policy (`OQ-3`); it changes only checkout text in E02.
- Open question: is the credit note for a refunded on-hold order issued automatically (spine AD-9) or by finance by hand (SightHost's AD-16)? Owner: architect with Afrilink finance, before E04.
- Open question: next event date (`OQ-1`), needed before E02 starts, sets whether E02 and slice A fit before sales open.
- Decision (2026-12-14): E02's PayFast ITN handling is ported from the SightHost platform's `supabase/functions/payfast-webhook/index.ts` (with `_shared/payfast/sign.ts` and `webhookMode.ts`, repo `SightHost/sighthost`). Keep: raw notice capture before any check, signature then amount-match enforcement, deterministic idempotency keys so PayFast retries never re-email, REVERSED/chargeback handling, failed-payment notices via the outbox, a billing alert on anomalies. Drop: subscriptions, installments, hosting, domain and service-order sagas, and the cPanel/customer-link side effects. Port from Deno Edge Function to the Worker (AD-1).
- Decision (2026-12-14): The ported ITN handler keeps AD-10's five hard checks (signature, merchant ID, source IP, amount, validate postback); SightHost's logging-only IP check is not adopted, though its source-IP logging is added. The validate postback alone does not prove the amount or the merchant. If PayFast changes its IP ranges, the IP list must be updated.
- Decision (2026-12-14): The hard source-IP check accepts PayFast's DNS-resolved hosts plus the ranges SightHost has observed in production, including `13.245.74.0/24` (PayFast's AWS Cape Town deployment, not in PayFast's published list). A notice that passes every check except the IP check is stored, leaves the order unpaid, and raises a finance alert, so a new PayFast range never silently loses a payment.
- Decision (2026-12-14): No `prd-epic` is needed; the PRD, the spine and UX Flow 1 settle E02's behaviour except the promo code rules above.
- Decision (2026-12-14): Early-bird is a price window on the ticket type, as UX Flow 4 shows; the spine had left price window versus ticket type to E02.
- Decision (2026-12-14): A REVERSED notice sets the order `disputed` and leaves tickets valid (spine AD-10, PRD lifecycle); SightHost's reversal handling, which marks the payment refunded, is not adopted.
- Decision (2026-12-14): SightHost's `webhookMode.ts` switch-night modes (maintenance, forward) are not adopted; only its client-IP header handling is a reference.
- Decision (2026-12-14): Sliced into 4 stories in one shared code lane (checkout, ITN handler, `apply_payment`), built in the order 1, 3, 4, 2: story 1 is the tracer path, stories 3 and 4 harden it, and story 2 goes last because it waits on the promo code rules and its discounts must reach the invoice lines.
- Assumption: A finance or event-team alert is an outbox email to an address held in settings, plus a flag the console lists.
- Assumption: The individual order limit is a database setting, default 10, so answering `OQ-11` needs no code change.
- Assumption: No live sales exist on today's system, so E02's migration moves test data only (spine Assumption 1, `OQ-10`).
- Assumption: Checkout records consent for the buyer only; delegates named by the buyer give their own consent later (E07).
- Parked: rate limiting beyond Turnstile (spine deferred decisions); revisit if abuse is seen on staging or in the first sales hour.
