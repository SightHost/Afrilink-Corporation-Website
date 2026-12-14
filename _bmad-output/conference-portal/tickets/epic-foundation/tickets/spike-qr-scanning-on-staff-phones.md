---
id: 4
type: spike
title: "Do staff phones read existing ticket QR codes fast enough?"
parent: epic-foundation
covers: []
context: ["_bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: []
refined: true
hitl: true
risk: medium
---

# Do staff phones read existing ticket QR codes fast enough?

## Description

E05 check-in assumes the browser camera reads today's `AFRILINK-TICKET:<uuid>` codes within a median under 3 seconds (OKR-2), and needs the venue connectivity answer (OQ-8). Waiting: E05.

## Approach

1. Build a throwaway scan page using BarcodeDetector with the self-hosted zxing-wasm polyfill.
2. A person scans five existing ticket QR codes on an iPhone (Safari) and an Android phone (Chrome).
3. Record decode success and decode-to-decision time against a staging lookup.
4. A person asks the event team whether the venue has reliable connectivity and records the answer.
5. Time box: 2 days.

## Acceptance Criteria

1. **Decodes on both phones:** All five codes decode on both phones.
   Verify: Spike Notes, check 1.
2. **Speed:** Median decode-to-decision time is recorded per phone.
   Verify: Spike Notes, check 2.
3. **Venue answer:** The event team's connectivity answer is recorded against OQ-8.
   Verify: Spike Notes, `Decision:` or `Open question:` line.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-17, AD-18)
- design — _bmad-output/conference-portal/ux-system-conference-portal/EXPERIENCE.md#flow-6--sipho-admits-delegates-at-the-door-uj-1-step-5-e05

## Notes

- Assumption: A person with both phone types runs step 2.
