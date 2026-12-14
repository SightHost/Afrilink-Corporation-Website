---
id: 3
type: spike
title: "Can a Worker render a one-page tax invoice PDF within CPU limits?"
parent: epic-foundation
covers: []
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: []
refined: true
hitl: false
risk: medium
---

# Can a Worker render a one-page tax invoice PDF within CPU limits?

## Description

E02 issues a tax invoice inside the payment flow (AD-12), rendered once with pdf-lib in the Worker. If pdf-lib exceeds the CPU limit, Browser Rendering is the fallback and AD-12 is amended. Waiting: E02.

## Approach

1. Render a one-page tax invoice with all SARS fields using pdf-lib and standard fonts.
2. Repeat with embedded Plus Jakarta Sans.
3. Measure CPU time per render under `wrangler dev` and on the staging Worker.
4. Store the PDF in a private Supabase Storage bucket and serve it by an HMAC-signed link with expiry.
5. Time box: 2 days.

## Acceptance Criteria

1. **Render fits:** Both font variants render within the Workers Paid CPU limit.
   Verify: Spike Notes, CPU ms per render.
2. **SARS fields:** The sample shows every field the spine's compliance list names.
   Verify: Spike Notes, sample PDF path.
3. **Signed link:** A valid signed link downloads the PDF; an expired one is refused.
   Verify: Spike Notes, check 3.
4. **Decision:** pdf-lib kept, or Browser Rendering adopted.
   Verify: Spike Notes, `Decision:` line.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-11, AD-12)

## Notes

- Assumption: The staging project from spike 1 supplies the private bucket; without it, steps 1–3 still run locally.
