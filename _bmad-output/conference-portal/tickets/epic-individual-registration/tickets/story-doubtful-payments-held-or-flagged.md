---
id: 4
type: story
title: "Late, failed, reversed and doubtful payments are held or flagged, never lost, and a R5 live purchase passes"
parent: epic-individual-registration
covers: ["E02-REQ-50", "E02-REQ-51", "E02-REQ-52", "E02-REQ-53", "E02-REQ-54", "E02-REQ-55", "E02-REQ-56", "E02-REQ-57", "E02-REQ-58", "E02-REQ-59", "E02-REQ-60", "E02-REQ-61", "E02-REQ-62", "E02-REQ-63", "E02-REQ-64", "E02-REQ-65", "E02-REQ-66", "E02-REQ-67"]
okrs: []
invariants: ["INV-2", "INV-3", "INV-12", "INV-16"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [1, 3]
refined: true
hitl: true
risk: high
---

# Late, failed, reversed and doubtful payments are held or flagged, never lost, and a R5 live purchase passes

## Description

The ported ITN handler answers each failed or unrunnable check with the status that makes PayFast stop or retry; a late payment with no seats goes on hold with its invoice and no tickets; reversals, second payments and source-IP failures alert finance; failed payments email the buyer once; old notices are redacted after 5 years. A person configures PayFast live mode and runs the R5 live purchase in production before sales open.

## Requirements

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

## Invariants & Boundaries

- Binding invariants: `INV-2` (proof of payment), `INV-3` (capacity hold), `INV-12` (invoice numbering), `INV-16` (tax documents never change)
- Must not change: the five hard checks and their order (AD-10); a forged or failed notice never blocks a later genuine one.
- Out of this story: deciding an on-hold order (epic-organiser-console slice A) and refunding one (E04).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-50 | Forged signature; wrong merchant; amount off by 1 cent; validate `INVALID` | 400; notice row records the failed check; order unpaid | Vitest gate 6 |
| E02-REQ-51 | Validate postback times out, then PayFast retries | First 500; retry applies the payment once | Vitest gate 6 |
| E02-REQ-52..54 | Valid notice from `203.0.113.5`; valid notice from `13.245.74.10` | First stored, order unpaid, one finance alert; second applied | Vitest |
| E02-REQ-55, E02-REQ-56 | Same valid notice sent 3 times | 3 notice rows; 1 payment; ticket emails sent once | Vitest + pgTAP gate 6 |
| E02-REQ-57, E02-REQ-59, E02-REQ-60 | Late payment for a sold-out type | Order `on_hold`; 0 tickets; 1 tax invoice; 1 event-team alert | pgTAP |
| E02-REQ-58 | Late payment with seats left | Order `paid`; tickets issued | pgTAP |
| E02-REQ-61..63 | `REVERSED` for a paid order | Order `disputed`; finance alert; tickets still valid | Vitest + pgTAP |
| E02-REQ-64, E02-REQ-65 | `FAILED` notice sent twice | Order `failed`; one failed-payment email | pgTAP |
| E02-REQ-66 | Second `COMPLETE` with a new `pf_payment_id` on a paid order | Payment recorded; finance alert; no new tickets | pgTAP |
| E02-REQ-67 | Notice dated 5 years and 1 day ago | Raw body redacted; result fields kept | pgTAP |
| Gate 1 | R5 live purchase in production | Order paid, ticket and invoice emails received | Production run by a person |

Verify: The gate 6 ITN tests pass on staging, a late payment for a sold-out type leaves the order on hold with an invoice and no tickets, and a R5 live purchase completes in production.

## References

- parent — _bmad-output/conference-portal/tickets/epic-individual-registration/epic-individual-registration.md, sections Requirements and Notes (ITN port decisions)
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-9, AD-10, AD-14, AD-19), section Structural seed and operations (gates 1, 6)
- reference (read-only) — SightHost/sighthost `supabase/functions/payfast-webhook/index.ts` (REVERSED handling, failed-payment idempotency key, billing alert, observed IP ranges), `supabase/functions/_shared/payfast/webhookMode.ts` (client-IP header order)

## Notes

- Assumption: A finance or event-team alert is an outbox email to an address held in settings, plus a flag the console lists.
- Assumption: The accepted IP ranges live in configuration, so a new PayFast range needs no code change.
- Open question: what does the buyer see and receive while an order is on hold (`INV-3`)?
- Open question: is the credit note for a refunded on-hold order automatic (AD-9) or manual (SightHost)? Settled before E04.
- High-risk extra check: before production sales open, send a sandbox notice from outside PayFast's ranges to staging and confirm the finance alert email arrives.
- From story 1: apply_payment still issues tickets for an expired order without a capacity check; REVERSED/other statuses are recorded as 'ignored'; an INVALID_PAYMENT 500 leaves the notice without an outcome; raise_finance_alert + email_outbox.dedupe_key exist for reuse.
