---
id: 1
type: story
title: "A buyer or booker asks for a refund in the portal, and the event team approves or declines it"
parent: epic-refund-requests
covers: ["E04-REQ-01", "E04-REQ-02", "E04-REQ-03", "E04-REQ-04", "E04-REQ-05", "E04-REQ-06", "E04-REQ-07", "E04-REQ-08", "E04-REQ-09", "E04-REQ-10", "E04-REQ-11", "E04-REQ-12", "E04-REQ-13", "E04-REQ-14", "E04-REQ-15", "E04-REQ-16", "E04-REQ-17", "E04-REQ-18", "E04-REQ-19", "E04-REQ-20", "E04-REQ-21"]
okrs: ["OKR-3", "OKR-6"]
invariants: ["INV-7", "INV-11", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md", "_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: ["3.4", "5.2"]
refined: false
hitl: true
risk: high
---

# A buyer or booker asks for a refund in the portal, and the event team approves or declines it

## Description

On `/account/orders/{id}` (delegate portal, left navy sidebar) a buyer, or a booker on `/account/company/bookings/{id}`, presses "Request refund", sees the event's refund policy summary in a `Modal`, chooses tickets and gives a reason. The database records the request and moves the order to `refund_requested`; the event team approves or declines through functions that the console's refunds screen calls (epic-organiser-console entry 8). A person loads each event's refund policy summary and deadline once Afrilink answers `OQ-3`.

## Requirements

- **E04-REQ-01 — Refund request:** WHEN an order's buyer or company booker requests a refund for chosen tickets with a reason, the database shall record a refund request.
- **E04-REQ-02 — Policy summary:** The refund request form shall show the event's refund policy summary.
- **E04-REQ-03 — Deadline in the portal:** IF the event's refund deadline has passed, THEN the order page shall show the policy and a contact link instead of "Request refund".
- **E04-REQ-04 — Deadline in the database:** IF a refund request arrives after the event's refund deadline, THEN the database shall refuse it with `REFUND_CLOSED`.
- **E04-REQ-05 — Reason required:** IF a refund request has no reason, THEN the database shall refuse it.
- **E04-REQ-06 — Eligible tickets:** IF a chosen ticket is void or already in an open refund request, THEN the database shall refuse the request.
- **E04-REQ-07 — Others' orders:** IF a user who is neither the order's buyer nor its company's booker requests a refund, THEN the database shall raise `FORBIDDEN`.
- **E04-REQ-08 — Bot check:** IF the Turnstile token fails server verification, THEN the Worker shall not record the refund request.
- **E04-REQ-09 — Requested state:** WHEN a refund request is recorded, the database shall set the order to `refund_requested`.
- **E04-REQ-10 — Tickets stay valid:** WHILE a refund request is open, the database shall leave its tickets valid.
- **E04-REQ-11 — Request shown:** WHILE a refund request is open, the order page shall show "Refund requested" and a dated timeline entry.
- **E04-REQ-12 (OKR-3) — Portal action:** WHEN a user submits a refund request, the portal shall record a portal-action event.
- **E04-REQ-13 — Event-team alert:** WHEN a refund request is recorded, the portal shall raise an event-team alert.
- **E04-REQ-14 (OKR-6) — State times:** The database shall store the time of every refund request state change.
- **E04-REQ-15 — Approve:** WHEN an event team user approves a refund request with a reason, the database shall set the request approved.
- **E04-REQ-16 — Decline:** WHEN an event team user declines a refund request with a reason, the database shall set the request declined.
- **E04-REQ-17 — Order after decline:** WHEN a refund request is declined, the database shall return the order to its status before the request.
- **E04-REQ-18 — Decision reason:** IF an event team user approves or declines without a reason, THEN the database shall refuse the decision.
- **E04-REQ-19 — Decision role:** IF a caller without the event team role decides a refund request, THEN the database shall raise `FORBIDDEN`.
- **E04-REQ-20 — Decision email:** WHEN a refund request is approved or declined, the database shall queue an email to the requester stating the decision.
- **E04-REQ-21 — Finance alert:** WHEN a refund request is approved, the portal shall raise a finance alert.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-11` (audit), `INV-13` (universal components), `INV-14` (accessibility), `INV-15` (SAST)
- Must not change: the order transitions owned by epic-individual-registration; this story adds `paid → refund_requested` and back through its own audited functions (AD-8, AD-20).
- Must not change: the portal pages sit in `PortalShell`'s left navy sidebar (EXPERIENCE.md Information architecture); no horizontal portal nav.
- Out of this story: paying the refund, voiding tickets and credit notes (story 2); the console refunds list and decision dialog (epic-organiser-console entry 8).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E04-REQ-01, E04-REQ-02, E04-REQ-09 | Buyer chooses 1 of 2 tickets, reason "Can't travel" | `Modal` shows the policy summary; request recorded; order `refund_requested` | pgTAP + UI test |
| E04-REQ-03, E04-REQ-04 | Deadline yesterday | `Alert` with policy and contact link, no button; direct call refused `REFUND_CLOSED` | UI test + pgTAP |
| E04-REQ-05, E04-REQ-06 | Empty reason; a void ticket; a ticket already requested | Refused each time | pgTAP |
| E04-REQ-07 | A named delegate who did not buy, and a booker of another company | `FORBIDDEN` | pgTAP gate 5 |
| E04-REQ-08 | Failing Turnstile token | No request; error envelope | Vitest |
| E04-REQ-10 | Ticket in an open request | Still valid; still listed in My Tickets | pgTAP |
| E04-REQ-11 | Order page with an open request | "Refund requested" `StatusPill`; dated `AuditTimeline` entry; toast on submit | UI test |
| E04-REQ-12 (OKR-3) | Request submitted | One `portal_actions` row | pgTAP |
| E04-REQ-13, E04-REQ-21 | Request recorded, then approved | Event-team alert, then finance alert | pgTAP |
| E04-REQ-14 (OKR-6) | Request, then decision | Both state times stored; one query returns business days to decision | pgTAP |
| E04-REQ-15, E04-REQ-16, E04-REQ-17 | Approve one request; decline another on a `partly_refunded` order | Approved; declined order returns to `partly_refunded`; audit rows | pgTAP |
| E04-REQ-18, E04-REQ-19 | Decision without reason; delegate and finance user decide | Refused; `FORBIDDEN` | pgTAP |
| E04-REQ-20 | Approve and decline | One decision email each to the requester | pgTAP |

Verify: On staging, a buyer requests a refund for one of two tickets; the order reads "Refund requested" with a dated timeline entry; an event team user declines it and the order returns to paid, with both state times stored.

## References

- parent — _bmad-output/conference-portal/tickets/epic-refund-requests/epic-refund-requests.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#key-flows (Flow 3, steps 1-3 and the deadline failure)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture (`/account/orders/{id}`, `/account/company/bookings/{id}`; left navy sidebar)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#component-patterns (Destructive actions, Status)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-8, AD-14, AD-20, AD-23, AD-27), section Design paradigm and boundaries (telemetry hooks)

## Notes

- Unknown: Afrilink's refund policy (`OQ-3`): who may request (buyer, booker, named delegate), until when, and whether checked-in tickets may be refunded. Refine this story once it is answered.
- Note: E01 ships My Tickets and the ticket page; if `/account/orders/{id}` does not exist yet, this story adds it to `apps/account`.
- Person step: load each event's refund policy summary and refund deadline into settings.
- High-risk extra check: submit the same ticket in two refund requests from two browsers at once; confirm one request is recorded.
