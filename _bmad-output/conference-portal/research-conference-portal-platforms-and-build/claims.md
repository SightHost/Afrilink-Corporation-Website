---
topic: conference portal platforms and build
type: technical
decision: What Afrilink must build, configure and pay for to deliver the conference portal
preset: standard
created: 2026-12-08T12:27
---

- (decision) Plan approved by user: 6 dimensions (PayFast, Supabase, Cloudflare, Resend+libraries, SA compliance, codebase gaps), breadth-first, standard preset, normal validation, no workflow orchestration.
- (decision) Round 1 digests landed: payfast-r1-1 (8 sources, payfast.io, payfast-php-sdk, WooCommerce docs), supabase-r1-1 (8 primary pages, 5 searches), cloudflare-r1-1 (7 primary pages).
- (decision) Plan change: user asked (2026-12-08) to include the Afrilink-telecoms repo at c:/Users/User/Documents/GitHub/Afrilink-telecoms as a codebase source for existing PayFast/Resend/Supabase/Cloudflare implementations; analyzed read-only by a codebase subagent.
- (claim) ref=[1] status=verified class=limit pub=2026-12 — Supabase built-in auth email sends only to team members, ~2/hour; custom SMTP required for production
- (claim) ref=[4] status=verified class=capability pub=2026-12 — Publishable key + user JWT runs as authenticated (RLS applies); secret key maps to service_role and bypasses RLS; legacy keys deprecated early 2027
- (claim) ref=[5] status=unverified class=capability pub=2026-12 — Supabase guidance: forward caller Authorization header so RLS applies (search summary)
- (claim) ref=[8] status=verified class=capability pub=2026-12 — Supabase has no Africa region; region fixed at creation
- (claim) ref=[3] status=verified class=pricing pub=2026-12 — Supabase Pro from $25/mo incl $10 compute credit, 7-day backups; Free pauses after 1 week and has no backups; PITR +$100/mo
- (claim) ref=[20] status=verified class=pricing pub=2026-12 — Workers Paid $5/mo min, 10M req + 30M CPU-ms included; Free 100k req/day, 10 ms CPU
- (claim) ref=[24] status=verified class=pricing pub=2026-12 — Cloudflare Zero Trust Free $0 up to 50 users incl Access
- (claim) ref=[26] status=verified class=capability pub=2026-12 — Turnstile siteverify tokens 300 s single-use; check hostname/action
- (claim) ref=[31] status=verified class=capability pub=2026-12 — PayFast Refunds API exists in official SDK; Onsite not available in sandbox
- (claim) ref=[32] status=unverified class=pricing pub=2026-12 — PayFast card 3.2%+R2, Instant EFT 2% min R2, refund R2 excl VAT (single source)
- (claim) ref=[50] status=unverified class=pricing pub=2026-12 — Resend Pro $20/mo 50k emails; Free 100/day cap (single source)
- (claim) ref=[73] status=verified class=regulator-guidance pub=2021-03 — SARS tax invoice fields; full > R5,000; abridged ≤ R5,000; within 21 days
- (claim) ref=[75] status=verified class=statute pub=2026-04 — VAT Act s21 credit note particulars
- (claim) ref=[80] status=verified class=statute pub=2026-12 — POPIA s69 consent or customer exception; opt-out in every message
- (claim) ref=[81] status=verified class=statute pub=2026-12 — POPIA s72 cross-border conditions
- (event) Run complete: 6 dimensions, PayFast+Supabase+Cloudflare+Resend/libs+compliance(2 rounds)+codebase (this repo + Afrilink-telecoms). Handed to architect and UX designer per user request.
