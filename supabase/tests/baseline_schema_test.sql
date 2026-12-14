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
select columns_are('public', 'ticket_types', array[
  'id', 'event_id', 'name', 'description', 'price_cents', 'capacity', 'sold', 'sales_end_at', 'sort_order'
], 'ticket_types has the baseline columns');
select columns_are('public', 'orders', array[
  'id', 'ticket_type_id', 'quantity', 'amount_cents', 'buyer_name', 'buyer_email', 'buyer_phone',
  'status', 'pf_payment_id', 'created_at', 'paid_at'
], 'orders has the baseline columns');
-- E01 story 2 (20261215010000_e01_delegates.sql) adds delegate_id and voided_at
select columns_are('public', 'tickets', array['id', 'order_id', 'checked_in_at', 'created_at', 'delegate_id', 'voided_at'],
  'tickets has the baseline columns plus the E01 delegate and void columns');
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

-- ---------------------------------------------------------------------------
-- Functions and their revoked grants
-- ---------------------------------------------------------------------------
select has_function('public', 'create_order', array['bigint', 'integer', 'text', 'text', 'text'], 'create_order exists');
select has_function('public', 'complete_order', array['uuid', 'text'], 'complete_order exists');
select is_definer('public', 'create_order', array['bigint', 'integer', 'text', 'text', 'text'], 'create_order is security definer');
select is_definer('public', 'complete_order', array['uuid', 'text'], 'complete_order is security definer');

select ok(not has_function_privilege('anon', 'public.create_order(bigint, integer, text, text, text)', 'execute'),
  'anon cannot execute create_order');
select ok(not has_function_privilege('authenticated', 'public.create_order(bigint, integer, text, text, text)', 'execute'),
  'authenticated cannot execute create_order');
select ok(not has_function_privilege('anon', 'public.complete_order(uuid, text)', 'execute'),
  'anon cannot execute complete_order');
select ok(not has_function_privilege('authenticated', 'public.complete_order(uuid, text)', 'execute'),
  'authenticated cannot execute complete_order');
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in ('public.create_order(bigint, integer, text, text, text)'::regprocedure,
                     'public.complete_order(uuid, text)'::regprocedure)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on create_order or complete_order'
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
-- Behaviour: create_order -> complete_order, SOLD_OUT, idempotent repeat
-- ---------------------------------------------------------------------------
insert into public.events (slug, title, starts_at, published)
values ('pgtap-event', 'pgTAP event', now() + interval '30 days', true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP General', 10000, 2 from public.events where slug = 'pgtap-event';
insert into public.events (slug, title, starts_at, published)
values ('pgtap-draft', 'pgTAP draft', now() + interval '30 days', false);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP Draft', 10000, 2 from public.events where slug = 'pgtap-draft';

create temp table t_order as
select * from public.create_order(
  (select id from public.ticket_types where name = 'pgTAP General'),
  2, '  Test Buyer ', ' Buyer@Example.COM ', '  '
);

select is((select count(*)::int from t_order), 1, 'create_order returns one order');
select is((select status from t_order), 'pending', 'the new order is pending');
select is((select amount_cents from t_order), 20000, 'amount is price x quantity');
select is((select buyer_name from t_order), 'Test Buyer', 'buyer name is trimmed');
select is((select buyer_email from t_order), 'buyer@example.com', 'buyer email is trimmed and lower-cased');
select is((select buyer_phone from t_order), null, 'a blank phone is stored as null');
select is(
  (select remaining from public.ticket_availability where ticket_type_id = (select id from public.ticket_types where name = 'pgTAP General')),
  0, 'the pending order holds both seats'
);

select throws_ok(
  $$ select public.create_order((select id from public.ticket_types where name = 'pgTAP General'), 1, 'Late Buyer', 'late@example.com') $$,
  'P0001', 'SOLD_OUT', 'create_order raises SOLD_OUT while seats are held'
);
select throws_ok(
  $$ select public.create_order(-1, 1, 'Some Buyer', 'some@example.com') $$,
  'P0001', 'TICKET_TYPE_NOT_FOUND', 'create_order raises TICKET_TYPE_NOT_FOUND'
);
select throws_ok(
  $$ select public.create_order((select id from public.ticket_types where name = 'pgTAP Draft'), 1, 'Some Buyer', 'some@example.com') $$,
  'P0001', 'EVENT_NOT_AVAILABLE', 'create_order raises EVENT_NOT_AVAILABLE for an unpublished event'
);
select throws_ok(
  $$ select public.create_order((select id from public.ticket_types where name = 'pgTAP General'), 11, 'Some Buyer', 'some@example.com') $$,
  'P0001', 'INVALID_QUANTITY', 'create_order raises INVALID_QUANTITY above 10'
);

select is(
  (select count(*)::int from public.complete_order((select id from t_order), 'pf-pgtap-1')),
  2, 'complete_order issues one ticket per seat'
);
select is((select status from public.orders where id = (select id from t_order)), 'paid', 'the order is paid');
select is((select pf_payment_id from public.orders where id = (select id from t_order)), 'pf-pgtap-1', 'the PayFast id is stored');
select isnt((select paid_at from public.orders where id = (select id from t_order)), null, 'paid_at is set');
select is((select sold from public.ticket_types where name = 'pgTAP General'), 2, 'sold counts the paid seats');

select is(
  (select count(*)::int from public.complete_order((select id from t_order), 'pf-pgtap-1')),
  0, 'a repeated complete_order issues nothing'
);
select is((select count(*)::int from public.tickets where order_id = (select id from t_order)), 2,
  'the order still has exactly two tickets');
select is((select sold from public.ticket_types where name = 'pgTAP General'), 2, 'sold is not counted twice');

select throws_ok(
  $$ select public.create_order((select id from public.ticket_types where name = 'pgTAP General'), 1, 'Late Buyer', 'late@example.com') $$,
  'P0001', 'SOLD_OUT', 'create_order raises SOLD_OUT once the seats are sold'
);

select * from finish();
rollback;
