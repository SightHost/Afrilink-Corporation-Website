# Codebase — Afrilink-telecoms repo (c:/Users/User/Documents/GitHub/Afrilink-telecoms), read-only, accessed 2026-12-08
Citations are path:line in that repo.
## Findings
- All server code is Supabase Edge Functions (Deno) under supabase/functions/; no Cloudflare Workers, Pages Functions or wrangler config; marketing + portal hosted on Cloudflare Pages via Git | ARCHITECTURE_FRAMEWORK.md:56-57; CLAUDE.md:145,298,302
- PayFast signature: MD5 over fields in insertion order, PHP-style urlencode incl ()!*'~ fix, &passphrase= appended; empty fields kept | supabase/functions/_shared/payfast/sign.ts:36-45,53-61,67-82,88
- 8 Deno tests on signing (passphrase, empty fields, PHP encoding, UTF-8) | _shared/payfast/sign.test.ts
- One-off checkout: payfast-initiate builds form with m_payment_id=invoice number, amount=invoice total; returns {action_url, fields} | payfast-initiate/index.ts:130-147,169-172
- Guest checkout: payfast-public-initiate with per-invoice payment_token UUID compared constant-time | payfast-public-initiate/index.ts:2-15,45,71-81
- Subscriptions subscription_type 1; cancel via signed PUT {PAYFAST_API_URL}/subscriptions/{token}/cancel with 3 retries | payfast-subscription-initiate/index.ts:164-187; hosting-subscription-cancel/index.ts:41-88
- ITN handler (verify_jwt=false): stores raw body in payfast_webhook_event first; signature; merchant_id; amount within 0.001; dedupe on pf_payment_id; insert payment then mark invoice paid | payfast-webhook/index.ts:626-660,682-689,884-934; supabase/config.toml:192-193
- Source IP checked against CIDR list via cf-connecting-ip/XFF but only logged, never blocks | payfast-webhook/index.ts:45-108,637-644
- FAILED → payment_failed email; REVERSED → payment refunded + audit + billing ticket | payfast-webhook/index.ts:761-875
- No /eng/query/validate call; no refund API call; refunds recorded after manual money movement | grep; refund-record/index.ts:1-35
- Payment insert and invoice update not one transaction (known dual-write risk) | memory/payfast_webhook_dual_write_risk.md:7-14
- Sandbox vs live by env URLs only (PAYFAST_PROCESS_URL, PAYFAST_API_URL) | .env.example:52-55
- PayFast env: PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY, PAYFAST_PASSPHRASE, PAYFAST_PROCESS_URL, PAYFAST_NOTIFY_URL, PAYFAST_API_URL
- Email: notification_outbox drained by notification-runner-v3 → POST api.resend.com/emails (raw fetch, no SDK), email_log, exponential backoff, 422 terminal, cron with x-cron-secret | notification-runner-v3/index.ts:52-58,169-233
- Templates React Email (@react-email/components 0.5.4, render 1.4.0); subjects from DB with {{key}} | _shared/email/templates; registry.tsx:11,124-137
- No PDF attachments by decision (AD-19); emails link to portal | memory/email_templates_react_email.md:11
- Auth email via Send Email Hook auth-email-hook verified with Standard Webhooks/svix HMAC (AUTH_EMAIL_HOOK_SECRET); Resend SMTP fallback | supabase/config.toml:52-53,131,137-140; auth-email-hook/index.ts:101-143
- Resend inbound webhook svix-verified | email-inbound-webhook:25-56
- Invoice tables: invoice (subtotal, vat_amount, total, ZAR, pdf_storage_path), invoice_line (vat_rate, vat_amount), payment (unique idempotency_key), credit_note (related_invoice_id) | migrations/20260429120000_initial_schema.sql:202-292,355-367
- Numbering INV-YYYY-NNNNNN and CN-YYYY-NNNNNN | initial_schema.sql:197-200; 20260430194409_admin_console_helpers.sql:37-43
- refund_record SECURITY DEFINER RPC (full / partial / goodwill_credit) | 20260717155917_refund_recording_foundation.sql:26
- Telecoms business not VAT-registered; VAT rates forced to 0 by CHECK; header from siteConfig.vatRegistered | memory/vat_model.md:7-53
- PDF via @react-pdf/renderer client-side | packages/ui/src/pdf/InvoiceDocument.tsx:17
- Auth: email+password with optional TOTP; invite/recovery via verifyOtp token_hash; PKCE | portal/src/domains/auth/pages/SignInPage.tsx:199,320,346-357; portal/src/shared/lib/supabase.ts:64-66
- Roles in auth.users raw_app_meta_data.role (customer|support|staff|admin|super_admin); no access-token hook; RLS customer_id = auth.uid() OR is_staff(auth.uid()) | _shared/auth.ts:52-93; initial_schema.sql:229-234
- Staff promotion script sets app_metadata.role via GoTrue admin API | scripts/ops-promote-staff.mjs:69-73
- Turnstile siteverify in marketing-contact and guest-order-initiate, but skipped when secret/token absent | marketing-contact/index.ts:109-120; guest-order-initiate/index.ts:56-66,127
- CI runs only marketing tests; no ITN or Resend integration tests | .github/workflows/ci.yml:72
## Looked for, not found
validate postback; refund API; sandbox flag; Workers/wrangler/Access; access-token hook; magic link; PDF attachments; Resend SDK; ITN/Resend tests.
