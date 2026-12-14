---
id: 2
type: story
title: "Delegates see their own tickets and QR codes, and update their details"
parent: epic-accounts-roles-my-tickets
covers: ["E01-REQ-15", "E01-REQ-16", "E01-REQ-17", "E01-REQ-18", "E01-REQ-19", "E01-REQ-20"]
okrs: ["OKR-3"]
invariants: ["INV-7", "INV-9", "INV-13", "INV-14", "INV-15"]
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md"]
after: [1]
refined: true
hitl: false
risk: medium
---

# Delegates see their own tickets and QR codes, and update their details

## Description

A signed-in delegate sees every live ticket naming them with its QR code and edits their own details; old UUID links keep working and portal actions are recorded for OKR-3.

## Requirements

- **E01-REQ-15 — My Tickets list:** WHEN a delegate opens My Tickets, the portal shall list every non-void ticket naming that delegate, with its QR code.
- **E01-REQ-16 — Others" tickets:** IF a delegate requests a ticket that does not name them, THEN the portal shall refuse it.
- **E01-REQ-17 — Link by email:** WHEN a person signs in, the portal shall link the delegate record with the same email to that account.
- **E01-REQ-18 — Old links keep working:** The portal shall keep existing ticket and order links by UUID working.
- **E01-REQ-19 — Own details:** WHEN a delegate saves their details, the portal shall update only that delegate's record.
- **E01-REQ-20 (OKR-3) — Portal action recorded:** WHEN a delegate views a ticket or saves details, the portal shall record a portal-action event.

## Invariants & Boundaries

- Binding invariants: `INV-7` (roles in data), `INV-9` (no personal data in QR), `INV-13`, `INV-14`, `INV-15`
- Must not change: QR payload `AFRILINK-TICKET:<uuid>`.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-15 | Delegate named on 2 tickets, 1 void | Only the live ticket shown, with its QR code | UI test |
| E01-REQ-16 | GET another person's ticket id | 403 error envelope | Vitest |
| E01-REQ-17 | First sign-in with an email used at checkout | Existing delegate record linked | pgTAP |
| E01-REQ-18 | Old `/events/ticket/?id=` link | Ticket page opens | Vitest |
| E01-REQ-20 | Delegate opens a ticket | One portal-action event row | pgTAP |

Verify: On staging, a delegate named on two tickets sees both with QR codes, cannot open a third person's ticket, and an old `/events/ticket/?id=` link still opens.

## References

- parent — _bmad-output/conference-portal/tickets/epic-accounts-roles-my-tickets/epic-accounts-roles-my-tickets.md, section Requirements
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#information-architecture
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#state-patterns
- design — _bmad-output/conference-portal/ux-system-conference-portal/DESIGN.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-16, AD-17)

## Notes

- Assumption: My Tickets keeps the last-loaded QR codes on the device for offline door use.
