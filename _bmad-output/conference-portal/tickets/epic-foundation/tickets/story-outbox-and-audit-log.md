---
id: 7
type: story
title: "Emails queue through the outbox and every change is audited"
parent: epic-foundation
covers: ["F0-REQ-08", "F0-REQ-09", "F0-REQ-10", "F0-REQ-11", "F0-REQ-12", "F0-REQ-13", "F0-REQ-22", "F0-REQ-26", "F0-REQ-27"]
okrs: []
invariants: ["INV-11"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [5, 6]
refined: true
hitl: false
risk: high
---

# Emails queue through the outbox and every change is audited

## Description

The ticket email moves onto an outbox drained every minute with retries and a heartbeat, every state change writes an audit row, manual edits are flagged, and signed links are verified.

## Requirements

- **F0-REQ-08 — Outbox queueing:** WHEN a portal function makes an email due, the function shall insert an outbox row in the same transaction.
- **F0-REQ-09 — Outbox drain:** The Worker shall drain the outbox every minute and retry a failed send up to 8 times.
- **F0-REQ-10 — Stale outbox warning:** IF an outbox row stays pending longer than 15 minutes, THEN the console shall show a warning.
- **F0-REQ-11 — Ticket email on outbox:** The portal shall send the ticket email through the outbox.
- **F0-REQ-12 — Audit row:** Every state-changing database function shall write an audit row in the same transaction.
- **F0-REQ-13 — Manual edit detection:** IF a protected table changes outside a portal function, THEN the database shall record a manual-edit audit row.
- **F0-REQ-22 — Signed links:** IF a signed link fails HMAC verification or has expired, THEN the Worker shall refuse it.
- **F0-REQ-26 — Heartbeat:** The outbox drain shall write a heartbeat row on every run.
- **F0-REQ-27 — Heartbeat warning:** IF the latest heartbeat is older than 1 hour, THEN the console shall show a warning.

## Invariants & Boundaries

- Binding invariants: `INV-11` (audit trail)
- Must not change: the ticket email's content and recipient.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| F0-REQ-08, F0-REQ-11 | Sandbox purchase completes | One outbox row created in the payment transaction; email delivered | pgTAP + staging run |
| F0-REQ-09 | Resend returns 500 three times | Row retried, then sent; attempts = 4 | Vitest with mocked Resend |
| F0-REQ-10 | Pending row aged 16 minutes | Console warning visible | Vitest + console shell |
| F0-REQ-13 | `update orders` in SQL editor | Audit row marked manual | pgTAP |
| F0-REQ-22 | Tampered or expired signed link | 403 with error envelope | Vitest |
| F0-REQ-26, F0-REQ-27 | Drain stopped 61 minutes | Heartbeat warning visible | Vitest |

Verify: A sandbox purchase on staging delivers the ticket email through the outbox and leaves an audit row; stopping the drain raises the console warning.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md, section Requirements
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-14, AD-15, AD-20, AD-28), section Contract index

## Notes

- High-risk extra check: kill the Worker mid-drain on staging and confirm no email is sent twice (Idempotency-Key).
