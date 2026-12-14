# Codebase (this repo @ d331003) — current Events & Ticketing inventory
Source: read-only codebase extract taken earlier this session (Explore subagent), citations path:line.
## Findings
- events table: slug, title, summary, description, venue, city, starts_at, ends_at, cover_image_url, published, featured; no status column | supabase/events-schema.sql:14-28
- ticket_types: price_cents (≥500, PayFast R5 min), capacity, sold, sales_end_at, sort_order | supabase/events-schema.sql:31-41
- orders: one ticket type per order, quantity 1–10, buyer_name/email/phone, status pending→paid|failed|expired, pf_payment_id, paid_at; expired can still become paid | supabase/events-schema.sql:44-57,146
- tickets: id uuid, order_id, checked_in_at; no attendee fields | supabase/events-schema.sql:61-66
- event_media gallery table; public bucket event-media | supabase/events-schema.sql:70-76,188-190
- ticket_availability view: capacity − sold − pending holds < 30 min | supabase/events-schema.sql:82-94
- create_order() SECURITY DEFINER with FOR UPDATE lock; error codes TICKET_TYPE_NOT_FOUND, EVENT_NOT_AVAILABLE, SALES_CLOSED, INVALID_QUANTITY, SOLD_OUT | supabase/events-schema.sql:100-133
- complete_order() idempotent: marks paid, increments sold, inserts tickets | supabase/events-schema.sql:139-156
- both functions revoked from public/anon/authenticated (service role only) | supabase/events-schema.sql:159-160
- RLS: anon reads published events/ticket_types/event_media; orders/tickets have no policies; Worker uses service-role key | supabase/events-schema.sql:167-183; worker/index.js:18-22
- pg_cron expire-unpaid-orders every 10 min, expires pending > 30 min | supabase/events-schema.sql:196-202
- API (no auth on any route): GET /api/events (60 s cache), POST /api/checkout, POST /api/payfast/itn, GET /api/orders/:id, GET /api/tickets/:id | worker/index.js:27-238
- /api/* routed to Worker, rest static assets | wrangler.jsonc:22
- PayFast: PAYFAST_MODE sandbox|live (sandbox set); MD5 signature in documented field order + passphrase; ITN checks signature, merchant_id, source IP via DNS lookup of PayFast hosts (switchable PAYFAST_IP_CHECK=off), amount ±1 cent, /eng/query/validate postback | worker/payfast.js:12-14,35-41,73-104; wrangler.jsonc:29
- Late payment after 30-min hold still issues tickets → possible oversell | docs/EVENTS_SETUP.md:204-207
- Result page polls order 12× every 2.5 s | src/views/EventCheckoutResultPage.jsx:19-32
- QR content AFRILINK-TICKET:<uuid>, generated client-side SVG | src/views/TicketPage.jsx:21
- Resend email: one link per ticket; skipped if RESEND_API_KEY unset; sender EVENTS_FROM_EMAIL | worker/email.js:15-65
- No check-in/scanner; staff set checked_in_at by hand | docs/EVENTS_SETUP.md:195-197
- No admin UI; all admin via Supabase dashboard | docs/EVENTS_SETUP.md:168-200
- Buyer-only data (name, email, optional phone) + terms/POPIA checkbox not stored; no accounts | src/components/BookingModal.jsx:164-195
- Past events by date; gallery modal; home reel with countdown | worker/index.js:64-67; src/views/EventsPage.jsx:215-227; src/components/EventsReel.jsx:21-28
- No free events, discounts, early-bird; manual refunds; no invoices/VAT/groups/waitlist/agenda; ZAR only | docs/EVENTS_SETUP.md:199-200,222-223
- Planned next steps: /admin/checkin behind Cloudflare Access, admin dashboard | docs/EVENTS_SETUP.md:219-221
- SUPABASE_URL placeholder | wrangler.jsonc:31
- Supabase stored EU/UK (no SA region) | docs/EVENTS_SETUP.md:59
