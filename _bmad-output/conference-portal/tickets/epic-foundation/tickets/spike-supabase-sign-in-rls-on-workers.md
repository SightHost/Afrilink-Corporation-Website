---
id: 1
type: spike
title: "Does Supabase sign-in with RLS work from a Worker on the Free plan?"
parent: epic-foundation
covers: []
context: ["_bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md"]
after: []
refined: true
hitl: true
risk: high
---

# Does Supabase sign-in with RLS work from a Worker on the Free plan?

## Description

F0 story 5 and every E01 story assume the Worker can verify Supabase tokens and query under RLS (AD-2), and that the Free plan supports custom SMTP and `pg_cron` (AD-28). If any check fails, AD-2, AD-7 or AD-28 is amended before F0 builds on it. Waiting: F0 stories 5–8, E01 stories 1–2.

## Approach

1. A person creates the staging Supabase Free project (region per the spine), a verified Resend transactional subdomain, and a Cloudflare Zero Trust team.
2. Build a throwaway Worker route that verifies an ES256 access token against the project JWKS with `jose`.
3. Forward the caller's token with the publishable key and run one select under an RLS policy using `has_role()` on a `user_roles` table.
4. Configure Resend custom SMTP in Supabase Auth and send a 6-digit code with a link-free template.
5. Schedule one `pg_cron` job on the Free project and confirm it runs.
6. Put an Access application on `/admin/*` only and confirm `/checkin` stays open.
7. Measure Worker-to-Supabase latency for London and Frankfurt from a Johannesburg request.
8. Time box: 2 days. Exit: a yes/no for each check.

## Acceptance Criteria

1. **Token verification:** A valid ES256 token passes and a tampered token returns 401.
   Verify: Spike Notes, check 1.
2. **RLS under the user's token:** A user with the role reads the row; a user without it reads none.
   Verify: Spike Notes, check 2.
3. **Email code on Free:** A 6-digit code arrives through Resend SMTP with no link in the email.
   Verify: Spike Notes, check 3, with a screenshot path.
4. **pg_cron on Free:** The scheduled job runs at least twice.
   Verify: Spike Notes, check 4.
5. **Access scoping:** `/admin/x` demands an Access login; `/checkin/x` does not.
   Verify: Spike Notes, check 5.
6. **Region decision:** Median latency for both regions is recorded and a region is chosen.
   Verify: Spike Notes, `Decision:` line; the spine's open region question is updated.

## References

- parent — _bmad-output/conference-portal/tickets/epic-foundation/epic-foundation.md
- architecture — _bmad-output/conference-portal/arch-spine-conference-portal/arch-spine-conference-portal.md (AD-2, AD-5, AD-6, AD-7, AD-28), section Delivery sequence

## Notes

- Assumption: The person who owns the Supabase, Resend and Cloudflare accounts does step 1 before the builder starts.
- Open question: Production region — London or Frankfurt — is settled here.
