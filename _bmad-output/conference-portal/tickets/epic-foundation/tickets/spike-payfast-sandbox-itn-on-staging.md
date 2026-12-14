---
id: 2
type: spike
title: "Does a PayFast sandbox payment notice reach staging and get stored?"
parent: epic-foundation
covers: []
context: ["_bmad-output/conference-portal/research-conference-portal-platforms-and-build/digests/payfast-r1-1.md", "_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: []
refined: true
hitl: true
risk: high
---

# Does a PayFast sandbox payment notice reach staging and get stored?

## Description

E02 checkout and E04 refunds assume every ITN is stored before checks (AD-10), that `amount_fee` arrives for OKR-8, and that refunds can use the Refunds API. Waiting: E02 and E04 (and F0 story 5"s sandbox purchase check).

## Approach

1. Deploy the current checkout to the staging Worker with PayFast sandbox credentials.
2. Add a raw `payment_notices` insert before the five existing ITN checks.
3. Make a sandbox purchase and confirm the notice row, its checks and `amount_fee`.
4. Call the Refunds API against the sandbox payment and record the response.
5. Write the plan for a R5 live purchase and refund in production once PayFast verification completes.
6. Time box: 2 days.

## Acceptance Criteria

1. **Notice stored:** A sandbox purchase leaves one `payment_notices` row before checks run.
   Verify: Spike Notes, check 1, with the row id.
2. **Fee present:** The stored notice carries `amount_fee`.
   Verify: Spike Notes, check 2.
3. **Refunds in sandbox:** The Refunds API sandbox result is recorded (works, or live only).
   Verify: Spike Notes, check 3.
4. **Live test plan:** The R5 live purchase-and-refund steps are written for the person who runs them.
   Verify: Spike Notes, `Decision:` line.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-9, AD-10)
- research — _bmad-output/conference-portal/research-conference-portal-platforms-and-build/digests/payfast-r1-1.md

## Notes

- Assumption: PayFast's public sandbox merchant credentials are enough for staging; live credentials wait for company verification.
