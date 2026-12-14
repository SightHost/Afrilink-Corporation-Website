---
id: 8
type: story
title: "Nightly encrypted backups restore cleanly"
parent: epic-foundation
covers: ["F0-REQ-23", "F0-REQ-24", "F0-REQ-25", "F0-REQ-28"]
okrs: []
invariants: ["INV-16"]
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: [5]
refined: true
hitl: true
risk: high
---

# Nightly encrypted backups restore cleanly

## Description

A nightly GitHub Actions job encrypts a dump of the database and documents bucket into R2, and a restore job proves it. A person creates the R2 bucket, generates the age key pair, keeps the private key offline, and sets the GitHub secrets.

## Requirements

- **F0-REQ-23 — Nightly backup:** Every night, the backup job shall write an encrypted dump of the database and documents bucket to Cloudflare R2.
- **F0-REQ-24 — Backup failure:** IF the backup job fails, THEN GitHub Actions shall mark the run failed and notify the repository owner.
- **F0-REQ-25 — Backup retention:** The backup store shall keep nightly copies 30 days and each post-event copy 5 years.
- **F0-REQ-28 — Restore drill:** WHEN the restore job runs, it shall restore the latest backup into a local stack and run the pgTAP suite.

## Invariants & Boundaries

- Binding invariants: `INV-16` (tax documents never change) — backups preserve issued documents unaltered
- Must not change: production data; the backup job reads only.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| F0-REQ-23 | Scheduled run | Encrypted object in R2 named by date | GitHub Actions log + R2 listing |
| F0-REQ-24 | Wrong DB password secret | Run fails; owner notified | GitHub Actions run |
| F0-REQ-25 | R2 lifecycle rules | 30-day rule on nightly prefix; post-event prefix has none | R2 rule listing |
| F0-REQ-28 | Manual restore run | Restore succeeds; pgTAP passes | GitHub Actions run |

Verify: The restore job restores last night's backup into a fresh local stack and the pgTAP suite passes.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md, section Requirements
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-28), section Structural seed and operations

## Notes

- Open question: Who holds the age private key, and where is it kept offline? Owner: Afrilink.
- Assumption: Backups connect over the IPv4 session pooler, since GitHub runners lack IPv6.
- High-risk extra check: decrypt one backup with the offline key on a second machine.
- Story 5's ci.yml deploy-production job runs 'supabase db push' before the Worker deploy; hook the pre-migration backup (AD-28) in ahead of that step.
