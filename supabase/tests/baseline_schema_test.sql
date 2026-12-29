-- pgTAP: the baseline migration holds every object the old events-schema.sql
-- defined (F0-REQ-01), and the booking functions still behave.
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
select has_extension('pgcrypto', 'pgcrypto is installed');
select has_extension('pg_cron', 'pg_cron is installed');

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------
select has_table('public', 'events', 'events table exists');
select has_table('public', 'ticket_types', 'ticket_types table exists');
select has_table('public', 'orders', 'orders table exists');
select has_table('public', 'tickets', 'tickets table exists');
select has_table('public', 'event_media', 'event_media table exists');

select columns_are('public', 'events', array[
  'id', 'slug', 'title', 'summary', 'description', 'venue', 'city', 'starts_at', 'ends_at',
  'cover_image_url', 'published', 'featured', 'created_at'
], 'events has the baseline columns');
-- E02 (20261216000000_e02_orders.sql) drops the stored `sold` counter (AD-19)
-- and adds the sales start and early-bird window.
select columns_are('public', 'ticket_types', array[
  'id', 'event_id', 'name', 'description', 'price_cents', 'capacity', 'sales_end_at', 'sort_order',
  'sales_start_at', 'early_bird_price_cents', 'early_bird_ends_at'
], 'ticket_types has the baseline columns (less sold) plus the E02 sales window');
select hasnt_column('public', 'ticket_types', 'sold', 'ticket_types.sold is dropped by E02 (availability is derived)');
-- E02 adds hold_expires_at and buyer_delegate_id to orders
select columns_are('public', 'orders', array[
  'id', 'ticket_type_id', 'quantity', 'amount_cents', 'buyer_name', 'buyer_email', 'buyer_phone',
  'status', 'pf_payment_id', 'created_at', 'paid_at', 'hold_expires_at', 'buyer_delegate_id',
  'billing_address', 'buyer_vat_number'
], 'orders has the baseline columns plus the E02 hold, buyer delegate and billing columns');
-- E01 story 2 (20261215010000_e01_delegates.sql) adds delegate_id and voided_at;
-- E02 adds order_line_id, ticket_type_id and the ticket's own gross and VAT cents
select columns_are('public', 'tickets', array[
  'id', 'order_id', 'checked_in_at', 'created_at', 'delegate_id', 'voided_at',
  'order_line_id', 'ticket_type_id', 'gross_cents', 'vat_cents'
], 'tickets has the baseline columns plus the E01 and E02 columns');
select columns_are('public', 'event_media', array['id', 'event_id', 'url', 'caption', 'sort_order'],
  'event_media has the baseline columns');

select col_is_pk('public', 'orders', 'id', 'orders.id is the primary key');
select col_type_is('public', 'orders', 'id', 'uuid', 'orders.id is a uuid (sent to PayFast as m_payment_id)');
select col_type_is('public', 'tickets', 'id', 'uuid', 'tickets.id is a uuid (encoded in the QR code)');
select col_default_is('public', 'orders', 'status', 'pending'::text, 'orders.status defaults to pending');
select col_is_unique('public', 'events', 'slug', 'events.slug is unique');
select fk_ok('public', 'ticket_types', 'event_id', 'public', 'events', 'id');
select fk_ok('public', 'orders', 'ticket_type_id', 'public', 'ticket_types', 'id');
select fk_ok('public', 'tickets', 'order_id', 'public', 'orders', 'id');
select fk_ok('public', 'event_media', 'event_id', 'public', 'events', 'id');

select has_index('public', 'orders', 'orders_ticket_type_status_idx', 'orders status index exists');
select has_index('public', 'tickets', 'tickets_order_idx', 'tickets order index exists');
select has_index('public', 'event_media', 'event_media_event_idx', 'event_media event index exists');

-- ---------------------------------------------------------------------------
-- View
-- ---------------------------------------------------------------------------
select has_view('public', 'ticket_availability', 'ticket_availability view exists');
select columns_are('public', 'ticket_availability', array['ticket_type_id', 'remaining'],
  'ticket_availability has ticket_type_id and remaining');
select ok(
  (select coalesce('security_invoker=true' = any(reloptions), false) from pg_class where oid = 'public.ticket_availability'::regclass),
  'ticket_availability is security_invoker'
);
-- E02 (20261216000000_e02_orders.sql) redefines remaining as
-- available_seats(type) = capacity - non-void tickets - live seat holds, and
-- makes the view server-only (it calls a service_role-only function).
select ok(has_table_privilege('service_role', 'public.ticket_availability', 'select'), 'service_role can read ticket_availability');
select ok(not has_table_privilege(r, 'public.ticket_availability', 'select'), format('%s cannot read ticket_availability', r))
  from unnest(array['anon', 'authenticated']) as r;

-- ---------------------------------------------------------------------------
-- Functions and their revoked grants
-- ---------------------------------------------------------------------------
-- E02 drops the baseline create_order (20261216000000_e02_orders.sql) and
-- complete_order (20261216010000_e02_payments.sql). Their successors are
-- create_checkout_order (hold seats) and apply_payment (pay, issue tickets);
-- submit_checkout_details names the delegates in between.
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname in ('create_order', 'complete_order')),
  'create_order and complete_order are dropped by E02');
select has_function('public', 'create_checkout_order', array['jsonb', 'uuid'], 'create_checkout_order exists');
select has_function('public', 'submit_checkout_details', array['uuid', 'jsonb', 'jsonb', 'jsonb'], 'submit_checkout_details exists');
select has_function('public', 'apply_payment', array['uuid', 'text', 'text', 'integer', 'integer', 'uuid'], 'apply_payment exists');

create temp table t_booking_fns (sig regprocedure);
insert into t_booking_fns values
  ('public.create_checkout_order(jsonb, uuid)'),
  ('public.submit_checkout_details(uuid, jsonb, jsonb, jsonb)'),
  ('public.apply_payment(uuid, text, text, integer, integer, uuid)');

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig)) from t_booking_fns;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_booking_fns, unnest(array['anon', 'authenticated']) as r;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_booking_fns)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the booking functions'
);

-- ---------------------------------------------------------------------------
-- Row Level Security and policies
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.events'::regclass), 'RLS is on for events');
select ok((select relrowsecurity from pg_class where oid = 'public.ticket_types'::regclass), 'RLS is on for ticket_types');
select ok((select relrowsecurity from pg_class where oid = 'public.orders'::regclass), 'RLS is on for orders');
select ok((select relrowsecurity from pg_class where oid = 'public.tickets'::regclass), 'RLS is on for tickets');
select ok((select relrowsecurity from pg_class where oid = 'public.event_media'::regclass), 'RLS is on for event_media');

select policies_are('public', 'events', array['public reads published events'], 'events has its one read policy');
select policies_are('public', 'ticket_types', array['public reads ticket types of published events'],
  'ticket_types has its one read policy');
select policies_are('public', 'event_media', array['public reads media of published events'],
  'event_media has its one read policy');
select policy_cmd_is('public', 'events', 'public reads published events', 'select', 'events policy is select-only');
select policy_cmd_is('public', 'ticket_types', 'public reads ticket types of published events', 'select',
  'ticket_types policy is select-only');
select policy_cmd_is('public', 'event_media', 'public reads media of published events', 'select',
  'event_media policy is select-only');
-- E01 (20261215000000_e01_roles.sql) adds staff read policies for
-- authenticated only; nothing exposes orders or tickets to anon or PUBLIC.
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('orders', 'tickets')
             and roles <> array['authenticated']::name[]), 0,
  'orders and tickets have no policies for anon or PUBLIC, so they are never exposed publicly');

-- ---------------------------------------------------------------------------
-- Storage bucket and cron job
-- ---------------------------------------------------------------------------
select results_eq(
  $$ select id::text, name::text, public from storage.buckets where id = 'event-media' $$,
  $$ values ('event-media', 'event-media', true) $$,
  'the public event-media bucket exists'
);
select results_eq(
  $$ select schedule::text from cron.job where jobname = 'expire-unpaid-orders' $$,
  $$ values ('*/10 * * * *') $$,
  'expire-unpaid-orders runs every 10 minutes'
);
-- Since 20261214010000_f0_audit.sql the job calls the audited function
-- (f0_audit_test.sql checks that the function expires old pending orders).
select ok(
  (select command like '%public.expire_unpaid_orders()%' from cron.job where jobname = 'expire-unpaid-orders'),
  'expire-unpaid-orders calls public.expire_unpaid_orders()'
);

-- ---------------------------------------------------------------------------
-- Behaviour: hold -> details -> pay, SOLD_OUT, idempotent repeat.
-- E02 replaced create_order -> complete_order with create_checkout_order ->
-- submit_checkout_details -> apply_payment; the same rules are checked on
-- the new path (e02_checkout_test.sql and e02_payments_test.sql go deeper).
-- ---------------------------------------------------------------------------
insert into public.events (slug, title, starts_at, published)
values ('pgtap-event', 'pgTAP event', now() + interval '30 days', true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP General', 10000, 2 from public.events where slug = 'pgtap-event';
insert into public.events (slug, title, starts_at, published)
values ('pgtap-draft', 'pgTAP draft', now() + interval '30 days', false);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP Draft', 10000, 2 from public.events where slug = 'pgtap-draft';

create schema pgtap_base;
-- p_lines for one ticket type
create function pgtap_base.line(p_type text, p_qty int) returns jsonb
language sql stable as $f$
  select jsonb_build_array(jsonb_build_object(
    'ticket_type_id', (select id from public.ticket_types where name = p_type), 'quantity', p_qty))
$f$;

create temp table t_order as
select (r ->> 'order_id')::uuid as id, r
  from (select public.create_checkout_order(pgtap_base.line('pgTAP General', 2)) as r) s;

select is((select count(*)::int from public.orders where id = (select id from t_order)), 1, 'create_checkout_order opens one order');
select is((select status from public.orders where id = (select id from t_order)), 'pending', 'the new order is pending');
select is((select amount_cents from public.orders where id = (select id from t_order)), 20000, 'amount is price x quantity');
select is((select (r ->> 'amount_cents')::int from t_order), 20000, 'the returned amount is price x quantity');
select is(
  (select remaining from public.ticket_availability where ticket_type_id = (select id from public.ticket_types where name = 'pgTAP General')),
  0, 'the pending order holds both seats'
);

select throws_ok(
  $$ select public.create_checkout_order(pgtap_base.line('pgTAP General', 1)) $$,
  'P0001', 'SOLD_OUT', 'create_checkout_order raises SOLD_OUT while seats are held'
);
select throws_ok(
  $$ select public.create_checkout_order(jsonb_build_array(jsonb_build_object(
       'ticket_type_id', (select coalesce(max(id), 0) + 1000 from public.ticket_types), 'quantity', 1))) $$,
  'P0001', 'TICKET_TYPE_NOT_FOUND', 'create_checkout_order raises TICKET_TYPE_NOT_FOUND'
);
select throws_ok(
  $$ select public.create_checkout_order(pgtap_base.line('pgTAP Draft', 1)) $$,
  'P0001', 'EVENT_NOT_AVAILABLE', 'create_checkout_order raises EVENT_NOT_AVAILABLE for an unpublished event'
);
-- The old INVALID_QUANTITY (> 10) is now ORDER_LIMIT, read from the
-- individual_order_limit setting (default 10)
select throws_ok(
  $$ select public.create_checkout_order(pgtap_base.line('pgTAP General', 11)) $$,
  'P0001', 'ORDER_LIMIT', 'create_checkout_order raises ORDER_LIMIT above 10'
);

-- The buyer is captured at the pay step (buyer fields were create_order's)
select lives_ok(
  $$ select public.submit_checkout_details(
       (select id from t_order),
       '{"first_name": "  Test ", "last_name": " Buyer ", "email": " Buyer@Example.COM ", "phone": "  "}'::jsonb,
       jsonb_build_array(
         jsonb_build_object('ticket_type_id', (select id from public.ticket_types where name = 'pgTAP General'),
                            'first_name', 'Seat', 'last_name', 'One', 'email', 'seat1@example.com'),
         jsonb_build_object('ticket_type_id', (select id from public.ticket_types where name = 'pgTAP General'),
                            'first_name', 'Seat', 'last_name', 'Two', 'email', 'seat2@example.com')),
       '{"given": false, "wording_version": "pgtap-v1"}'::jsonb) $$,
  'submit_checkout_details names the two seats'
);
select is((select buyer_name from public.orders where id = (select id from t_order)), 'Test Buyer', 'buyer name is trimmed');
select is((select buyer_email from public.orders where id = (select id from t_order)), 'buyer@example.com',
  'buyer email is trimmed and lower-cased');
select is((select buyer_phone from public.orders where id = (select id from t_order)), null, 'a blank phone is stored as null');

create temp table t_paid as
select public.apply_payment((select id from t_order), 'payfast', 'pf-pgtap-1', 20000, 0) as r;
select is(jsonb_array_length((select r -> 'ticket_ids' from t_paid)), 2, 'apply_payment issues one ticket per seat');
select is((select count(*)::int from public.tickets where order_id = (select id from t_order)), 2, 'the order has two tickets');
select is((select status from public.orders where id = (select id from t_order)), 'paid', 'the order is paid');
select is((select pf_payment_id from public.orders where id = (select id from t_order)), 'pf-pgtap-1', 'the PayFast id is stored');
select isnt((select paid_at from public.orders where id = (select id from t_order)), null, 'paid_at is set');
-- Was "sold counts the paid seats": the holds are released and the two
-- non-void tickets now take the seats
select is((select count(*)::int from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
            where l.order_id = (select id from t_order) and h.released_at is null), 0, 'paying releases the holds');
select is(
  (select remaining from public.ticket_availability where ticket_type_id = (select id from public.ticket_types where name = 'pgTAP General')),
  0, 'the paid tickets take the seats'
);

select is(public.apply_payment((select id from t_order), 'payfast', 'pf-pgtap-1', 20000, 0), (select r from t_paid),
  'a repeated apply_payment returns the first result');
select is((select count(*)::int from public.tickets where order_id = (select id from t_order)), 2,
  'the order still has exactly two tickets');
select is(
  (select remaining from public.ticket_availability where ticket_type_id = (select id from public.ticket_types where name = 'pgTAP General')),
  0, 'seats are not counted twice'
);

select throws_ok(
  $$ select public.create_checkout_order(pgtap_base.line('pgTAP General', 1)) $$,
  'P0001', 'SOLD_OUT', 'create_checkout_order raises SOLD_OUT once the seats are sold'
);

select * from finish();
rollback;
