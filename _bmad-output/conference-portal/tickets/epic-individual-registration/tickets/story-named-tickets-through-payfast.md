---
id: 1
type: story
title: "A delegate buys tickets for named people through PayFast, and each person receives their own ticket"
parent: epic-individual-registration
covers: ["E02-REQ-01", "E02-REQ-02", "E02-REQ-03", "E02-REQ-04", "E02-REQ-05", "E02-REQ-06", "E02-REQ-07", "E02-REQ-08", "E02-REQ-09", "E02-REQ-10", "E02-REQ-11", "E02-REQ-12", "E02-REQ-13", "E02-REQ-14", "E02-REQ-15", "E02-REQ-16", "E02-REQ-17", "E02-REQ-18", "E02-REQ-19", "E02-REQ-20", "E02-REQ-21", "E02-REQ-22", "E02-REQ-23", "E02-REQ-24", "E02-REQ-25", "E02-REQ-26", "E02-REQ-27", "E02-REQ-28", "E02-REQ-29"]
okrs: ["OKR-1", "OKR-8"]
invariants: ["INV-2", "INV-7", "INV-8", "INV-9", "INV-13", "INV-14", "INV-15", "INV-17"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: ["1.2", "1.7", "2.2"]
refined: true
hitl: true
risk: high
---

# A delegate buys tickets for named people through PayFast, and each person receives their own ticket

## Description

The tracer path for E02: a guest buyer picks tickets at the current early-bird or full price, names a delegate per ticket, gives or refuses consent and pays through PayFast; a validated ITN runs `apply_payment`, which issues one ticket per named delegate and queues their emails. A person configures the PayFast sandbox merchant and passphrase on staging and runs the sandbox purchase.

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

## Invariants & Boundaries

- Binding invariants: `INV-2` (proof of payment), `INV-7` (roles in data), `INV-8` (secrets server-side), `INV-9` (no personal data in QR), `INV-13` (components), `INV-14` (accessibility), `INV-15` (SAST), `INV-17` (cents, VAT-inclusive)
- Must not change: existing `/api/checkout`, `/api/payfast/itn`, `/api/orders/:id` and `/api/tickets/:id` paths (AD-23); QR payload `AFRILINK-TICKET:<uuid>` (AD-17).
- Out of this story: promo codes (story 2), tax invoices and billing address (story 3), on-hold, reversal and failed-payment paths (story 4).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-02, E02-REQ-03 | Clock inside, then after, the early-bird window; a type past its sales window | Early-bird then full price; closed type not offered | pgTAP + UI test |
| E02-REQ-04, E02-REQ-05 | Choose 2 of a type with capacity 10 | Pending order; availability 8 for 30 minutes | pgTAP |
| E02-REQ-06 | Two buyers race for the last seat | One hold; the other gets `SOLD_OUT` and returns to step 1 | pgTAP concurrency + UI test |
| E02-REQ-07 | Request 11 tickets with limit 10 | Refused with an error envelope | Vitest |
| E02-REQ-09 | Hold aged 31 minutes, expiry job runs | Order `expired`; seats released | pgTAP |
| E02-REQ-11 | Two tickets naming `A@x.co ` and `a@x.co` | One delegate record | pgTAP |
| E02-REQ-13 | Missing or failed Turnstile token | 4xx envelope; no order row | Vitest |
| E02-REQ-14, E02-REQ-15 | Submit with consent untouched, then ticked | Two consent rows: not given, then `given`, each with wording version | UI test + pgTAP |
| E02-REQ-16, E02-REQ-17 | 2 × R 3 500,00 | Summary total R 7 000,00 incl. VAT, no fee line | UI test |
| E02-REQ-19, E02-REQ-20 | Sandbox ITN | Notice row stored before checks; all five check results recorded | Vitest + staging run |
| E02-REQ-21..24 | Valid `COMPLETE` notice for a 2-delegate order | Order `paid`; 2 tickets, one per delegate, each with gross and VAT cents; payment fee from `amount_fee` | pgTAP + Vitest |
| E02-REQ-25 | Same `pf_payment_id` applied twice | Second call returns the first result; no new rows | pgTAP |
| E02-REQ-26 | Order paid | 2 outbox rows, one per delegate email | pgTAP |
| E02-REQ-27, E02-REQ-28 | Return from PayFast paid; return cancelled | Two ticket links; "Payment not completed. You weren't charged." with cart kept | UI test |
| E02-REQ-29 | Existing test order and ticket before and after the migration | Same UUIDs; old `/events/ticket/?id=` link and QR still resolve | pgTAP + Vitest |
| OKR-1, OKR-8 | Query orders by status per event; fees ÷ amounts | Both figures returned by one query each | pgTAP |

Verify: On staging, a guest buys two early-bird tickets for two named people with the PayFast sandbox; each person receives their own ticket email, the order reads paid, and the payment carries PayFast's fee.

## References

- parent — _bmad-output/conference-portal/tickets/epic-individual-registration/epic-individual-registration.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 1)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-9, AD-10, AD-13, AD-16, AD-17, AD-19, AD-23, AD-26), section Contract index
- reference (read-only) — SightHost/sighthost `supabase/functions/payfast-webhook/index.ts` (raw capture, idempotency keys), `supabase/functions/_shared/payfast/sign.ts` (PHP-compatible signature encoding)

## Notes

- Seed code: today's `create_order()`, `complete_order()` and `worker/payfast.js` five checks; `apply_payment` replaces `complete_order()` (AD-9) and the stored `sold` counter is dropped (AD-19).
- Assumption: The individual order limit is a database setting, default 10 (`OQ-11`).
- Assumption: Checkout records consent for the buyer only.
- Open question: may one order mix ticket types? Order lines allow either answer without a schema change.
- Assumption: Until that is answered, the checkout UI offers one ticket type per order, as UX Flow 1 shows.
- High-risk extra check: replay one sandbox ITN five times and confirm one payment, two tickets and two emails.
