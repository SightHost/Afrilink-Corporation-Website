# Brief

Decision: what must be built, configured and paid for to run a South African conference ticketing portal (single organiser, ZAR, attendance fees only) on Supabase + Cloudflare Workers + PayFast + Resend, with QR tickets, check-in, company bulk bookings with VAT invoices, refunds, delegate database.

Dimensions (breadth-first):
1. PayFast — integration modes, ITN, refunds API, fees, sandbox, verification, IP ranges, settlement.
2. Supabase — Auth options + custom SMTP, RLS with user JWT from Workers, regions, plans/pricing, pg_cron, storage, backups.
3. Cloudflare — Workers limits/pricing, Access/Zero Trust, Turnstile, Cron triggers, Queues, custom domain.
4. Resend + libraries — Resend pricing/limits/attachments/domain; browser QR scanning & offline; PDF generation on Workers; CSV.
5. SA compliance — SARS VAT tax invoice and credit note requirements; POPIA operators, s72 cross-border, s69 direct marketing consent.
6. Codebase gap analysis per epic (repo at d331003).

Preset standard: 3 parallel researchers, 8 sources/round, depth 2. Validation normal.
