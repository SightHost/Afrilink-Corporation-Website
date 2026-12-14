# Supabase — round 1 digest (accessed 2026-12-08)
## Findings
- Built-in auth email sends only to org team members; no SLA; not for production | https://supabase.com/docs/guides/auth/auth-smtp | Supabase | undated | high | limit
- Built-in email: 2 emails/hour/project; lifted only by custom SMTP or Send Email hook | https://supabase.com/docs/guides/auth/rate-limits ; auth-smtp | high | limit
- Custom SMTP: any address; starts at 30 emails/hour, adjustable | auth-smtp | high | limit
- Custom SMTP config: host/port/user/pass/from, dashboard or Management API; Resend named as example | auth-smtp | high | process
- Deliverability: SPF/DKIM/DMARC, own domain, separate auth vs marketing domains, CAPTCHA | auth-smtp | high | process
- Custom SMTP on Free, Pro, Team | https://supabase.com/pricing | current | high | pricing
- Auth rate limits: /signup,/recover,/resend,/magiclink,/otp 30 per 5 min per IP; 60 s between OTP/magic link per user; /verify 30/5 min; /token 150/5 min; SMS 30/h | rate-limits | high | limit
- Sb-Forwarded-For header for per-user IP limiting via proxy (needs secret key, opt-in) | rate-limits | high | capability
- Phone MFA add-on $75/mo first project; SMS via third-party provider | pricing | medium | pricing
- Publishable key (sb_publishable_) client-safe, RLS-limited; secret key (sb_secret_) = service_role, BYPASSRLS; secret keys rejected from browsers (401) | https://supabase.com/docs/guides/api/api-keys | undated | high | capability
- Legacy anon/service_role keys deprecated "early 2027" | api-keys | high | version
- Publishable key + user JWT → authenticated role, RLS applies | api-keys | high | capability
- Official guidance: forward caller's Authorization header so RLS applies | https://supabase.com/docs/guides/functions/auth (search summary) | medium | process
- Community: Hono middleware getClaims(jwt) works | answeroverflow | low | capability
- @supabase/server (~1.9.x) runs on Workers with nodejs_compat; withClaims lets anonymous through | supabase.github.io/server (search summary) | medium | version
- Asymmetric signing keys preferred (ES256); JWKS at https://<project>.supabase.co/auth/v1/.well-known/jwks.json; getClaims() recommended; HS256 legacy | https://supabase.com/docs/guides/auth/signing-keys | high | capability
- JWKS cache 10 min edge (+10 client); migration steps migrate→rotate→wait ≥1h15 → revoke | signing-keys | high | process
- RBAC pattern: user_roles + role_permissions tables, custom_access_token_hook adds user_role claim, authorize(permission) security-definer used in RLS | https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac | high | process
- [inference, medium] role change takes effect on token refresh.
- 17 regions + 3 general; none in Africa; region fixed at creation; "data-location control, not proof of compliance" | https://supabase.com/docs/guides/platform/regions | high | capability
- SA region existed in alpha, removed | https://github.com/supabase/supabase/discussions/3515 (summary) | medium | capability
- Pricing: Free $0 (500 MB DB, 50k MAU, 5 GB egress, 1 GB storage, no backups, 1-day logs); Pro from $25/mo (8 GB, 100k MAU, 250 GB egress, 100 GB storage, $10 compute credit, 7-day daily backups, 7-day logs); Team from $599/mo; PITR $100/mo per 7 days | https://supabase.com/pricing | high | pricing
- Free projects pause after 1 week inactivity; max 2 active; paid never paused | pricing | high | limit
- Second source for Pro $25 and Team $599 | https://schematichq.com/blog/supabase-pricing | 2026 | medium | pricing
- Compute: Micro $10 (covered by credit), Small $15, Medium $60 ... | pricing | high | pricing
- Supabase Cron = pg_cron; can call HTTP via pg_net | https://supabase.com/docs/guides/cron (summary) | medium | capability
- Database webhooks via pg_net (beta); Queues via pgmq | summaries | medium | capability
- Private buckets via signed URLs (createSignedUrl); image transformations Pro+ (100 origin images then $5/1,000) | storage docs; pricing | medium/high | capability
- DPA at supabase.com/legal/dpa accepted via terms (SCCs, UK addendum); signable copy in dashboard (DPA 260601) | https://supabase.com/legal/dpa | high/medium | process
- SOC 2 Type 2 report only Team+ | https://supabase.com/docs/guides/security/soc-2-compliance | high | capability
## Leads
passwordless-login docs (magic link vs OTP, link prefetching by scanners); @supabase/ssr on Workers; getClaims local verification; default signing system for new projects; latency SA→EU; data residency FAQ.
## Looked for but could not find
First-party Workers + user-token RLS example; per-SMS price; official magic link vs OTP comparison; Africa region; DPA version date; exact 2027 legacy-key date.
