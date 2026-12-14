-- pgTAP: E02 checkout (INV-2, INV-7, INV-10, INV-13, INV-15, INV-17; AD-8,
-- AD-13, AD-16, AD-19, AD-26, AD-27; E02-REQ-02..07, 09..11, 14, 15, 22, 24).
-- Checks 20261216000000_e02_orders.sql and 20261216020000_e02_consent.sql:
-- settings and VAT rates; the price and sales windows; create_checkout_order
-- (validation, the order limit, seat holds, the last seat); expiry releasing
-- holds; submit_checkout_details (buyer, named delegates, appended consent);
-- find_or_create_delegate linking; consents append-only.
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.
--
-- now() is fixed for the whole transaction, so a hold "lapses" by moving
-- hold_expires_at / expires_at back by hand.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------
select has_table('public', t, format('%s table exists', t))
  from unnest(array['settings', 'tax_rates', 'order_lines', 'seat_holds', 'order_delegates', 'consents']::name[]) as t;

select columns_are('public', 'settings', array['key', 'value', 'description', 'updated_at'], 'settings has its columns');
select columns_are('public', 'tax_rates', array['id', 'rate_bp', 'effective_from'], 'tax_rates has its columns');
select columns_are('public', 'order_lines', array[
  'id', 'order_id', 'ticket_type_id', 'quantity', 'unit_price_cents', 'line_total_cents', 'early_bird', 'created_at'
], 'order_lines has its columns');
select columns_are('public', 'seat_holds', array[
  'id', 'order_line_id', 'ticket_type_id', 'quantity', 'expires_at', 'released_at', 'created_at'
], 'seat_holds has its columns');
select columns_are('public', 'order_delegates', array['order_line_id', 'seat_no', 'delegate_id'],
  'order_delegates has its columns');
select columns_are('public', 'consents', array[
  'id', 'delegate_id', 'purpose', 'status', 'wording_version', 'order_id', 'source', 'recorded_at'
], 'consents has its columns (no personal values)');

select has_column('public', 'ticket_types', c, format('ticket_types.%s exists', c))
  from unnest(array['sales_start_at', 'early_bird_price_cents', 'early_bird_ends_at']::name[]) as c;
select hasnt_column('public', 'ticket_types', 'sold', 'ticket_types.sold is dropped (AD-19)');
select has_column('public', 'orders', c, format('orders.%s exists', c))
  from unnest(array['hold_expires_at', 'buyer_delegate_id']::name[]) as c;
select col_is_null('public', 'orders', c, format('orders.%s is nullable until the pay step', c))
  from unnest(array['buyer_name', 'buyer_email', 'ticket_type_id']::name[]) as c;
select col_not_null('public', 'tickets', c, format('tickets.%s is required', c))
  from unnest(array['ticket_type_id', 'gross_cents', 'vat_cents']::name[]) as c;
select col_is_null('public', 'tickets', 'order_line_id', 'tickets.order_line_id is nullable (legacy tickets)');

select col_is_pk('public', 'settings', 'key', 'settings.key is the primary key');
select col_is_pk('public', 'order_delegates', array['order_line_id', 'seat_no'], 'one named delegate per seat');
select col_is_unique('public', 'seat_holds', 'order_line_id', 'one hold per order line');
select col_is_unique('public', 'tax_rates', 'effective_from', 'one rate per effective time');
select fk_ok('public', 'order_lines', 'order_id', 'public', 'orders', 'id');
select fk_ok('public', 'order_lines', 'ticket_type_id', 'public', 'ticket_types', 'id');
select fk_ok('public', 'seat_holds', 'order_line_id', 'public', 'order_lines', 'id');
select fk_ok('public', 'seat_holds', 'ticket_type_id', 'public', 'ticket_types', 'id');
select fk_ok('public', 'order_delegates', 'order_line_id', 'public', 'order_lines', 'id');
select fk_ok('public', 'order_delegates', 'delegate_id', 'public', 'delegates', 'id');
select fk_ok('public', 'tickets', 'order_line_id', 'public', 'order_lines', 'id');
select fk_ok('public', 'tickets', 'ticket_type_id', 'public', 'ticket_types', 'id');
select fk_ok('public', 'orders', 'buyer_delegate_id', 'public', 'delegates', 'id');
select fk_ok('public', 'consents', 'delegate_id', 'public', 'delegates', 'id');
select fk_ok('public', 'consents', 'order_id', 'public', 'orders', 'id');

select has_index('public', 'orders', 'orders_pending_hold_idx', 'pending-hold index exists');
select has_index('public', 'order_lines', 'order_lines_ticket_type_idx', 'order_lines ticket type index exists');
select has_index('public', 'seat_holds', 'seat_holds_live_idx', 'live seat holds index exists');
select has_index('public', 'order_delegates', 'order_delegates_delegate_idx', 'order_delegates delegate index exists');
select has_index('public', 'tickets', 'tickets_ticket_type_live_idx', 'live tickets per type index exists');
select has_index('public', 'tickets', 'tickets_order_line_idx', 'tickets order line index exists');
select has_index('public', 'consents', 'consents_delegate_purpose_idx', 'consents delegate/purpose index exists');

select has_trigger('public', 'consents', 'consents_no_update_delete', 'consents append-only row trigger exists');
select has_trigger('public', 'consents', 'consents_no_truncate', 'consents append-only truncate trigger exists');
select hasnt_trigger('public', 'orders', 'orders_sync_buyer_delegate', 'the paid-order delegate trigger is dropped');

-- ---------------------------------------------------------------------------
-- RLS, policies and table grants (AD-8)
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = format('public.%I', t)::regclass), format('RLS is on for %s', t))
  from unnest(array['settings', 'tax_rates', 'order_lines', 'seat_holds', 'order_delegates', 'consents']) as t;

select policies_are('public', 'order_lines', array['finance and event team read order lines'], 'order_lines has its one read policy');
select policies_are('public', 'seat_holds', array['finance and event team read seat holds'], 'seat_holds has its one read policy');
select policies_are('public', 'order_delegates', array['finance and event team read order delegates'],
  'order_delegates has its one read policy');
select policies_are('public', 'consents', array['event team reads consents'], 'consents has its one read policy');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('settings', 'tax_rates')), 0,
  'settings and tax_rates have no policies (server-only)');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('order_lines', 'seat_holds', 'order_delegates', 'consents')
      and (roles <> array['authenticated']::name[] or cmd <> 'SELECT')),
  0, 'the E02 checkout policies are select-only, for authenticated only'
);

select ok(not has_table_privilege(r, format('public.%I', t), p), format('%s holds no %s on %s', r, p, t))
  from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['settings', 'tax_rates', 'order_lines', 'seat_holds', 'order_delegates', 'consents']) as t,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;
select ok(not has_table_privilege('anon', format('public.%I', t), 'select'), format('anon cannot select %s', t))
  from unnest(array['settings', 'tax_rates', 'order_lines', 'seat_holds', 'order_delegates', 'consents']) as t;
select ok(has_table_privilege('authenticated', format('public.%I', t), 'select'), format('authenticated may select %s (under RLS)', t))
  from unnest(array['order_lines', 'seat_holds', 'order_delegates', 'consents']) as t;
select ok(not has_table_privilege('authenticated', format('public.%I', t), 'select'), format('authenticated cannot select %s', t))
  from unnest(array['settings', 'tax_rates']) as t;
select ok(has_table_privilege('service_role', format('public.%I', t), 'select'), format('service_role can read %s', t))
  from unnest(array['settings', 'tax_rates', 'order_lines', 'seat_holds', 'order_delegates', 'consents']) as t;
select ok(has_table_privilege('service_role', 'public.ticket_availability', 'select'), 'service_role can read ticket_availability');
select ok(not has_table_privilege(r, 'public.ticket_availability', 'select'), format('%s cannot read ticket_availability', r))
  from unnest(array['anon', 'authenticated']) as r;

-- ---------------------------------------------------------------------------
-- Functions (AD-27): callables service_role only; helpers nobody, except
-- available_seats (service_role, for the ticket_availability view)
-- ---------------------------------------------------------------------------
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname in ('create_order', 'sync_buyer_delegate')),
  'create_order and sync_buyer_delegate are dropped');

create temp table t_callable (sig regprocedure);
insert into t_callable values
  ('public.create_checkout_order(jsonb, uuid)'),
  ('public.submit_checkout_details(uuid, jsonb, jsonb, jsonb)'),
  ('public.fail_order(uuid)'),
  ('public.expire_unpaid_orders()');

create temp table t_internal (sig regprocedure, writes boolean);
insert into t_internal values
  ('public.setting(text)', false),
  ('public.vat_rate_bp(timestamptz)', false),
  ('public.vat_of(integer, integer)', false),
  ('public.price_now(public.ticket_types, timestamptz)', false),
  ('public.find_or_create_delegate(text, text, text, text, text)', true),
  ('public.release_order_holds(uuid, text, text)', true),
  ('public.consents_append_only()', false);

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig))
  from (select sig from t_callable union all select sig from t_internal
        union all select 'public.available_seats(bigint)'::regprocedure) s;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig))
  from (select sig from t_callable union all select sig from t_internal
        union all select 'public.available_seats(bigint)'::regprocedure) s;
select ok((select 'app.via_fn=on' = any(proconfig) from pg_proc where oid = sig), format('%s marks portal-function context', sig))
  from (select sig from t_callable union all select sig from t_internal where writes) s;

select ok(has_function_privilege('service_role', sig, 'execute'), format('service_role can execute %s', sig)) from t_callable;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_callable, unnest(array['anon', 'authenticated']) as r;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute internal %s', r, sig))
  from t_internal, unnest(array['anon', 'authenticated', 'service_role']) as r;
select ok(has_function_privilege('service_role', 'public.available_seats(bigint)', 'execute'),
  'service_role can execute available_seats (the ticket_availability view calls it)');
select ok(not has_function_privilege(r, 'public.available_seats(bigint)', 'execute'), format('%s cannot execute available_seats', r))
  from unnest(array['anon', 'authenticated']) as r;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_callable union all select sig from t_internal
                     union all select 'public.available_seats(bigint)'::regprocedure)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the E02 checkout functions'
);
select ok(has_function_privilege('authenticated', 'public.my_tickets(uuid)', 'execute'),
  'my_tickets (redefined) is still granted to authenticated');
select ok(not has_function_privilege('anon', 'public.my_tickets(uuid)', 'execute'), 'anon cannot execute my_tickets');

-- ---------------------------------------------------------------------------
-- Settings and VAT rates
-- ---------------------------------------------------------------------------
select is((select value from public.settings where key = 'individual_order_limit'), '10'::jsonb, 'individual_order_limit is 10 (OQ-11)');
select is((select value from public.settings where key = 'card_hold_minutes'), '30'::jsonb, 'card_hold_minutes is 30 (AD-19)');
select is((select jsonb_typeof(value) from public.settings where key = 'finance_alert_email'), 'string',
  'finance_alert_email is seeded as a string');
select ok((select value ?& array['legal_name', 'vat_number', 'address'] from public.settings where key = 'supplier_details'),
  'supplier_details holds legal name, VAT number and address');
select ok((select bool_and(description like 'PLACEHOLDER:%') from public.settings
            where key in ('finance_alert_email', 'supplier_details')),
  'the placeholder settings say so in their description');
select is((select count(*)::int from public.settings
            where (value::text ~ 'PLACEHOLDER|example\.invalid') and description not like 'PLACEHOLDER:%'), 0,
  'every setting with a placeholder value has a description starting PLACEHOLDER:');
select is(public.setting('card_hold_minutes'), '30'::jsonb, 'setting(key) reads a value');
select throws_ok($$ select public.setting('no-such-setting') $$, 'P0001', 'SETTING_MISSING', 'a missing setting raises SETTING_MISSING');

select results_eq(
  $$ select rate_bp from public.tax_rates where effective_from = '2018-04-01 00:00:00+02'::timestamptz $$,
  $$ values (1500) $$,
  'tax_rates holds 15% from 2018-04-01'
);
select is(public.vat_rate_bp(now()), 1500, 'the rate in force now is 1500 bp');
select throws_ok($$ select public.vat_rate_bp('2000-01-01'::timestamptz) $$, 'P0001', 'NO_TAX_RATE',
  'no rate before the first effective date raises NO_TAX_RATE');
select is(public.vat_of(350000, 1500), 45652, 'VAT inside R3,500.00 at 15% is R456.52');
select is(public.vat_of(250000, 1500), 32609, 'VAT inside R2,500.00 at 15% rounds half up to R326.09');

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.events (slug, title, starts_at, published) values
  ('pgtap-e02-main', 'pgTAP E02 Main', now() + interval '30 days', true),
  ('pgtap-e02-other', 'pgTAP E02 Other', now() + interval '40 days', true),
  ('pgtap-e02-draft', 'pgTAP E02 Draft', now() + interval '30 days', false);

insert into public.ticket_types (event_id, name, price_cents, capacity, sales_start_at, sales_end_at,
                                 early_bird_price_cents, early_bird_ends_at)
select e.id, v.name, v.price, v.cap, v.start_at, v.end_at, v.eb_price, v.eb_end
  from public.events e
  join (values
    ('pgtap-e02-main',  'pgTAP E02 Standard',   350000, 10, null::timestamptz, null::timestamptz, null::int, null::timestamptz),
    ('pgtap-e02-main',  'pgTAP E02 Early',      350000, 10, null, null, 250000, now() + interval '7 days'),
    ('pgtap-e02-main',  'pgTAP E02 Early Over', 350000, 10, null, null, 250000, now() - interval '1 day'),
    ('pgtap-e02-main',  'pgTAP E02 Not Yet',    10000,  10, now() + interval '1 day', null, null, null),
    ('pgtap-e02-main',  'pgTAP E02 Closed',     10000,  10, null, now() - interval '1 day', null, null),
    ('pgtap-e02-main',  'pgTAP E02 Last Seat',  10000,  1,  null, null, null, null),
    ('pgtap-e02-main',  'pgTAP E02 Expiry',     10000,  5,  null, null, null, null),
    ('pgtap-e02-main',  'pgTAP E02 Replace',    10000,  2,  null, null, null, null),
    ('pgtap-e02-main',  'pgTAP E02 Details',    10000,  20, null, null, null, null),
    ('pgtap-e02-main',  'pgTAP E02 Limit',      10000,  50, null, null, null, null),
    ('pgtap-e02-main',  'pgTAP E02 Limit Two',  10000,  50, null, null, null, null),
    ('pgtap-e02-other', 'pgTAP E02 Other',      10000,  10, null, null, null, null),
    ('pgtap-e02-draft', 'pgTAP E02 Draft',      10000,  10, null, null, null, null)
  ) as v(slug, name, price, cap, start_at, end_at, eb_price, eb_end) on v.slug = e.slug;

create schema pgtap_e02c;
create function pgtap_e02c.tt(p_name text) returns bigint
language sql stable as $f$ select id from public.ticket_types where name = p_name $f$;
-- p_lines with one line
create function pgtap_e02c.line(p_name text, p_qty int) returns jsonb
language sql stable as $f$
  select jsonb_build_array(jsonb_build_object('ticket_type_id', pgtap_e02c.tt(p_name), 'quantity', p_qty))
$f$;
-- p_delegates: seat n named "Seat <n>" with the n-th email
create function pgtap_e02c.seats(p_name text, p_emails text[]) returns jsonb
language sql stable as $f$
  select jsonb_agg(jsonb_build_object('ticket_type_id', pgtap_e02c.tt(p_name),
                                      'first_name', 'Seat', 'last_name', s.n::text, 'email', s.email) order by s.n)
    from unnest(p_emails) with ordinality as s(email, n)
$f$;

-- Early-bird constraints
select throws_ok(
  $$ insert into public.ticket_types (event_id, name, price_cents, capacity, early_bird_price_cents, early_bird_ends_at)
     select id, 'bad', 350000, 1, 400000, now() + interval '1 day' from public.events where slug = 'pgtap-e02-main' $$,
  '23514', null, 'an early-bird price above the full price is refused');
select throws_ok(
  $$ insert into public.ticket_types (event_id, name, price_cents, capacity, early_bird_price_cents, early_bird_ends_at)
     select id, 'bad', 350000, 1, 400, now() + interval '1 day' from public.events where slug = 'pgtap-e02-main' $$,
  '23514', null, 'an early-bird price under the PayFast minimum is refused');
select throws_ok(
  $$ insert into public.ticket_types (event_id, name, price_cents, capacity, early_bird_price_cents)
     select id, 'bad', 350000, 1, 250000 from public.events where slug = 'pgtap-e02-main' $$,
  '23514', null, 'an early-bird price without an end is refused');
select throws_ok(
  $$ insert into public.ticket_types (event_id, name, price_cents, capacity, early_bird_ends_at)
     select id, 'bad', 350000, 1, now() + interval '1 day' from public.events where slug = 'pgtap-e02-main' $$,
  '23514', null, 'an early-bird end without a price is refused');

-- ---------------------------------------------------------------------------
-- Price window (E02-REQ-03)
-- ---------------------------------------------------------------------------
create temp table t_early as select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Early', 1)) as r;
select is((select (r -> 'lines' -> 0 ->> 'unit_price_cents')::int from t_early), 250000, 'inside the window the early-bird price applies');
select is((select (r -> 'lines' -> 0 ->> 'early_bird')::boolean from t_early), true, 'and the line is marked early_bird');
select results_eq(
  $$ select unit_price_cents, line_total_cents, early_bird from public.order_lines
      where order_id = (select (r ->> 'order_id')::uuid from t_early) $$,
  $$ values (250000, 250000, true) $$,
  'the order line stores the early-bird price'
);
select is((select (r ->> 'vat_cents')::int from t_early), 32609, 'VAT is worked out on the early-bird price');

create temp table t_over as select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Early Over', 1)) as r;
select is((select (r -> 'lines' -> 0 ->> 'unit_price_cents')::int from t_over), 350000, 'after the window the full price applies');
select is((select (r -> 'lines' -> 0 ->> 'early_bird')::boolean from t_over), false, 'and the line is not early_bird');

-- ---------------------------------------------------------------------------
-- Sales window and validation (E02-REQ-02, 04, 05)
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Not Yet', 1)) $$,
  'P0001', 'SALES_NOT_OPEN', 'before sales_start_at → SALES_NOT_OPEN');
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Closed', 1)) $$,
  'P0001', 'SALES_CLOSED', 'after sales_end_at → SALES_CLOSED');

select throws_ok($$ select public.create_checkout_order('[]'::jsonb) $$, 'P0001', 'INVALID_LINES', 'an empty array → INVALID_LINES');
select throws_ok($$ select public.create_checkout_order(null) $$, 'P0001', 'INVALID_LINES', 'no lines → INVALID_LINES');
select throws_ok($$ select public.create_checkout_order('{"ticket_type_id": 1, "quantity": 1}'::jsonb) $$,
  'P0001', 'INVALID_LINES', 'an object instead of an array → INVALID_LINES');
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Standard', 0)) $$,
  'P0001', 'INVALID_LINES', 'quantity 0 → INVALID_LINES');
select throws_ok(
  $$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Standard', 1) || pgtap_e02c.line('pgTAP E02 Standard', 1)) $$,
  'P0001', 'INVALID_LINES', 'the same ticket type twice → INVALID_LINES');
select throws_ok(
  $$ select public.create_checkout_order(jsonb_build_array(jsonb_build_object(
       'ticket_type_id', pgtap_e02c.tt('pgTAP E02 Standard'), 'quantity', 1.5))) $$,
  'P0001', 'INVALID_LINES', 'a non-integer quantity → INVALID_LINES');
select throws_ok(
  $$ select public.create_checkout_order(jsonb_build_array(jsonb_build_object(
       'ticket_type_id', pgtap_e02c.tt('pgTAP E02 Standard'), 'quantity', '2'))) $$,
  'P0001', 'INVALID_LINES', 'a quantity given as a string → INVALID_LINES');

create temp table t_orders_before as select count(*)::int as n from public.orders;
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Limit', 11)) $$,
  'P0001', 'ORDER_LIMIT', '11 tickets with the limit at 10 → ORDER_LIMIT');
select throws_ok(
  $$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Limit', 6) || pgtap_e02c.line('pgTAP E02 Limit Two', 5)) $$,
  'P0001', 'ORDER_LIMIT', 'the limit counts every line of the order');
select is((select count(*)::int from public.orders), (select n from t_orders_before), 'a refused order leaves no order row');

select throws_ok(
  $$ select public.create_checkout_order(jsonb_build_array(jsonb_build_object(
       'ticket_type_id', (select coalesce(max(id), 0) + 1000 from public.ticket_types), 'quantity', 1))) $$,
  'P0001', 'TICKET_TYPE_NOT_FOUND', 'an unknown ticket type → TICKET_TYPE_NOT_FOUND');
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Draft', 1)) $$,
  'P0001', 'EVENT_NOT_AVAILABLE', 'an unpublished event → EVENT_NOT_AVAILABLE');
select throws_ok(
  $$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Standard', 1) || pgtap_e02c.line('pgTAP E02 Other', 1)) $$,
  'P0001', 'MIXED_EVENTS', 'ticket types of two events → MIXED_EVENTS');

-- ---------------------------------------------------------------------------
-- Hold (AD-19, E02-REQ-06, 07): 2 of capacity 10
-- ---------------------------------------------------------------------------
create temp table t_hold as
select (r ->> 'order_id')::uuid as id, r
  from (select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Standard', 2)) as r) s;

select results_eq(
  $$ select status, quantity, amount_cents, ticket_type_id, buyer_name, buyer_email, buyer_delegate_id
       from public.orders where id = (select id from t_hold) $$,
  $$ values ('pending'::text, 2, 700000, pgtap_e02c.tt('pgTAP E02 Standard'), null::text, null::text, null::uuid) $$,
  'the order is pending for 2 seats at R3,500.00 each, with no buyer yet'
);
select is((select hold_expires_at from public.orders where id = (select id from t_hold)), now() + interval '30 minutes',
  'the hold lasts card_hold_minutes (30) from now');
select ok(
  (select abs(extract(epoch from ((r ->> 'hold_expires_at')::timestamptz - (now() + interval '30 minutes')))) < 1 from t_hold),
  'the returned hold_expires_at is now() + 30 minutes (within a second)'
);
select results_eq(
  $$ select ticket_type_id, quantity, unit_price_cents, line_total_cents, early_bird
       from public.order_lines where order_id = (select id from t_hold) $$,
  $$ values (pgtap_e02c.tt('pgTAP E02 Standard'), 2, 350000, 700000, false) $$,
  'one order line priced at the full price'
);
select results_eq(
  $$ select h.ticket_type_id, h.quantity, h.expires_at, h.released_at
       from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
      where l.order_id = (select id from t_hold) $$,
  $$ values (pgtap_e02c.tt('pgTAP E02 Standard'), 2, now() + interval '30 minutes', null::timestamptz) $$,
  'one live seat hold for the line'
);
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Standard')), 8, 'available_seats counts the hold (10 - 2)');
select is((select remaining from public.ticket_availability where ticket_type_id = pgtap_e02c.tt('pgTAP E02 Standard')), 8,
  'ticket_availability.remaining is 8');

select ok((select r ?& array['order_id', 'hold_expires_at', 'amount_cents', 'vat_cents', 'event', 'lines'] from t_hold),
  'the result has order_id, hold_expires_at, amount_cents, vat_cents, event and lines');
select is((select (r ->> 'amount_cents')::int from t_hold), 700000, 'the returned amount is 2 x 350000');
select is((select (r ->> 'vat_cents')::int from t_hold), 91304, 'the returned VAT is 2 x round(350000 x 1500 / 11500)');
select is((select r -> 'event' from t_hold), '{"slug": "pgtap-e02-main", "title": "pgTAP E02 Main"}'::jsonb,
  'the result names the event');
select is(
  (select r -> 'lines' from t_hold),
  jsonb_build_array(jsonb_build_object('ticket_type_id', pgtap_e02c.tt('pgTAP E02 Standard'), 'name', 'pgTAP E02 Standard',
    'quantity', 2, 'unit_price_cents', 350000, 'line_total_cents', 700000, 'early_bird', false)),
  'the result lists the line'
);
select results_eq(
  $$ select entity, actor_kind, job, source from public.audit_log
      where action = 'create_checkout_order'
        and (entity_id = (select id::text from t_hold)
          or entity_id in (select l.id::text from public.order_lines l where l.order_id = (select id from t_hold))
          or entity_id in (select h.id::text from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
                            where l.order_id = (select id from t_hold)))
      order by entity $$,
  $$ values ('order_lines'::text, 'system'::text, 'guest-checkout'::text, 'function'::text),
            ('orders'::text, 'system'::text, 'guest-checkout'::text, 'function'::text),
            ('seat_holds'::text, 'system'::text, 'guest-checkout'::text, 'function'::text) $$,
  'create_checkout_order audits the order, the line and the hold (job guest-checkout)'
);

-- ---------------------------------------------------------------------------
-- The last seat, taken twice in a row (AD-19)
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Last Seat', 1)) $$, 'the first buyer holds the last seat');
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Last Seat', 1)) $$,
  'P0001', 'SOLD_OUT', 'the second buyer gets SOLD_OUT');

-- ---------------------------------------------------------------------------
-- Expiry releases the hold (AD-19)
-- ---------------------------------------------------------------------------
create temp table t_exp as
select (public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Expiry', 2)) ->> 'order_id')::uuid as id;
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Expiry')), 3, 'the expiry fixture holds 2 of 5');

-- "Time passes": lapse the hold by hand
update public.seat_holds set expires_at = now() - interval '1 minute'
 where order_line_id in (select id from public.order_lines where order_id = (select id from t_exp));
update public.orders set hold_expires_at = now() - interval '1 minute' where id = (select id from t_exp);

select cmp_ok(public.expire_unpaid_orders(), '>=', 1, 'expire_unpaid_orders expires the lapsed order');
select is((select status from public.orders where id = (select id from t_exp)), 'expired', 'the order is expired');
select is(
  (select h.released_at from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
    where l.order_id = (select id from t_exp)),
  now(), 'its hold is released'
);
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Expiry')), 5, 'the seats are available again');
select is(
  (select count(*)::int from public.audit_log a
     join public.seat_holds h on a.entity = 'seat_holds' and a.entity_id = h.id::text
     join public.order_lines l on l.id = h.order_line_id
    where l.order_id = (select id from t_exp) and a.action = 'expire_unpaid_orders' and a.job = 'expire-unpaid-orders'),
  1, 'the release is audited'
);
select is((select status from public.orders where id = (select id from t_hold)), 'pending', 'a live hold is not expired');

-- ---------------------------------------------------------------------------
-- A re-hold replaces the buyer's earlier order (review loop 1, amendment A):
-- the replaced pending order is expired and its seats released in the same
-- transaction, before the new holds are taken
-- ---------------------------------------------------------------------------
create temp table t_rep1 as
select (public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Replace', 2)) ->> 'order_id')::uuid as id;
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Replace')), 0, 'the replace fixture holds 2 of 2');
select throws_ok($$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Replace', 1)) $$,
  'P0001', 'SOLD_OUT', 'without replacing, the buyer''s own hold blocks the new one');

create temp table t_rep2 as
select (public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Replace', 1), (select id from t_rep1)) ->> 'order_id')::uuid as id;
select isnt((select id from t_rep2), (select id from t_rep1), 'the re-hold opens a new order');
select is((select status from public.orders where id = (select id from t_rep1)), 'expired', 'the replaced order is expired');
select is(
  (select count(*)::int from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
    where l.order_id = (select id from t_rep1) and h.released_at is null),
  0, 'the replaced order''s hold is released'
);
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Replace')), 1, 'its seats are available again: only the new hold counts');
select set_eq(
  $$ select a.entity, a.changed_fields from public.audit_log a
      where a.action = 'create_checkout_order' and a.job = 'guest-checkout'
        and (a.entity_id = (select id::text from t_rep1)
             or a.entity_id in (select h.id::text from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
                                 where l.order_id = (select id from t_rep1)))
        and a.changed_fields in (array['status'], array['released_at']) $$,
  $$ values ('orders'::text, array['status']), ('seat_holds'::text, array['released_at']) $$,
  'expiring the replaced order and releasing its hold are audited (job guest-checkout)'
);

-- An unknown or non-pending id is ignored
select lives_ok(
  $$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Replace', 1), (select id from t_rep1)) $$,
  'replacing an order that is no longer pending is ignored');
select is((select status from public.orders where id = (select id from t_rep1)), 'expired', 'the non-pending order is unchanged');
select is((select status from public.orders where id = (select id from t_rep2)), 'pending', 'the other buyer''s order is untouched');
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Replace')), 0, 'both seats are held again');
select lives_ok(
  $$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Details', 1), gen_random_uuid()) $$,
  'replacing an unknown order id is ignored');

-- A re-hold that fails (SOLD_OUT) changes nothing: the replaced order keeps its hold
select throws_ok(
  $$ select public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Replace', 3), (select id from t_rep2)) $$,
  'P0001', 'SOLD_OUT', 'a re-hold for more seats than exist is SOLD_OUT');
select is((select status from public.orders where id = (select id from t_rep2)), 'pending', 'after a failed re-hold the earlier order is still pending');
select is(public.available_seats(pgtap_e02c.tt('pgTAP E02 Replace')), 0, 'and still holds its seat');

-- ---------------------------------------------------------------------------
-- submit_checkout_details (E02-REQ-09, 10, 11, 14, 15; AD-16, AD-26)
-- ---------------------------------------------------------------------------
create temp table t_sub as
select (public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Details', 2)) ->> 'order_id')::uuid as id;

create temp table t_sub_r as
select public.submit_checkout_details(
  (select id from t_sub),
  '{"first_name": " Nomsa ", "last_name": "Khumalo", "email": " Nomsa@Example.COM ", "phone": "+27 82 555 0000"}'::jsonb,
  pgtap_e02c.seats('pgTAP E02 Details', array['A@x.co ', 'a@x.co']),
  '{"given": false, "wording_version": "checkout-v1"}'::jsonb) as r;

select is((select count(*)::int from public.delegates where email = 'a@x.co'), 1, 'A@x.co and a@x.co are one delegate (AD-16)');
select results_eq(
  $$ select od.seat_no, d.email from public.order_delegates od
       join public.order_lines l on l.id = od.order_line_id
       join public.delegates d on d.id = od.delegate_id
      where l.order_id = (select id from t_sub) order by od.seat_no $$,
  $$ values (1, 'a@x.co'::text), (2, 'a@x.co'::text) $$,
  'one order_delegates row per seat, both naming that delegate'
);
select results_eq(
  $$ select buyer_name, buyer_email, buyer_phone from public.orders where id = (select id from t_sub) $$,
  $$ values ('Nomsa Khumalo'::text, 'nomsa@example.com'::text, '+27 82 555 0000'::text) $$,
  'the buyer fields are filled, trimmed, the email lower-cased'
);
select is((select buyer_delegate_id from public.orders where id = (select id from t_sub)),
  (select id from public.delegates where email = 'nomsa@example.com'), 'buyer_delegate_id is the buyer''s delegate');
select results_eq(
  $$ select first_name, last_name, phone from public.delegates where email = 'nomsa@example.com' $$,
  $$ values ('Nomsa'::text, 'Khumalo'::text, '+27 82 555 0000'::text) $$,
  'the buyer''s delegate holds the buyer''s name and phone'
);
select results_eq(
  $$ select c.delegate_id, c.purpose, c.status, c.wording_version, c.order_id, c.source
       from public.consents c where c.order_id = (select id from t_sub) $$,
  $$ values ((select id from public.delegates where email = 'nomsa@example.com'), 'event_invitations'::text,
             'not_given'::text, 'checkout-v1'::text, (select id from t_sub), 'checkout'::text) $$,
  'one not_given consent row with the wording version shown'
);
select is((select r ->> 'order_id' from t_sub_r), (select id::text from t_sub), 'the result names the order');
select is((select (r ->> 'amount_cents')::int from t_sub_r), 20000, 'the result has the amount');
select is((select r -> 'buyer' from t_sub_r), '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
  'the result has the cleaned buyer');
select is((select r ->> 'event_title' from t_sub_r), 'pgTAP E02 Main', 'the result has the event title');
select is((select r -> 'lines' from t_sub_r), '[{"name": "pgTAP E02 Details", "quantity": 2}]'::jsonb, 'the result lists the line');
select results_eq(
  $$ select entity, count(*)::int from public.audit_log
      where action = 'submit_checkout_details' and job = 'guest-checkout' and source = 'function'
      group by entity order by entity $$,
  $$ values ('consents'::text, 1), ('order_delegates'::text, 2), ('orders'::text, 1) $$,
  'submit_checkout_details audits the order, each named seat and the consent row'
);
select is(
  (select count(*)::int from public.audit_log
    where action = 'create_delegate' and job = 'guest-checkout'
      and entity_id in (select id::text from public.delegates where email in ('nomsa@example.com', 'a@x.co'))),
  2, 'each new delegate writes one create_delegate row'
);
select is(
  (select count(*)::int from public.audit_log
    where source = 'sql' and (entity_id = (select id::text from t_sub)
       or entity_id in (select id::text from public.delegates where email in ('nomsa@example.com', 'a@x.co')))),
  0, 'the pay step writes no sql rows'
);

-- A repeat (back from a PayFast cancel) replaces the seats and appends consent
select lives_ok(
  $$ select public.submit_checkout_details(
       (select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['b@x.co', 'a@x.co']),
       '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'submit_checkout_details can be repeated while the hold lives'
);
select results_eq(
  $$ select od.seat_no, d.email from public.order_delegates od
       join public.order_lines l on l.id = od.order_line_id
       join public.delegates d on d.id = od.delegate_id
      where l.order_id = (select id from t_sub) order by od.seat_no $$,
  $$ values (1, 'b@x.co'::text), (2, 'a@x.co'::text) $$,
  'the repeat replaces the named seats'
);
select results_eq(
  $$ select status, count(*)::int from public.consents where order_id = (select id from t_sub) group by status order by status $$,
  $$ values ('given'::text, 1), ('not_given'::text, 1) $$,
  'the repeat appends a given row; the not_given row stays (append-only)'
);
select is((select buyer_phone from public.orders where id = (select id from t_sub)), null, 'the repeat replaces the buyer fields');
select results_eq(
  $$ select entity, count(*)::int from public.audit_log
      where action = 'submit_checkout_details' group by entity order by entity $$,
  $$ values ('consents'::text, 2), ('order_delegates'::text, 6), ('orders'::text, 2) $$,
  'the repeat audits the removed seats, the new seats, the order and the consent'
);

-- Validation (buyer, consent, delegates)
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'an empty first name → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'a missing last name → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "not-an-email"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'a bad buyer email → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com", "phone": "call me"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'a bad phone → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "Checkout V1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'a bad consent wording version → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), '{"given": "yes", "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'a consent answer that is not a boolean → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co']), null) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'no consent answer → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       '[]'::jsonb, '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'no delegates → INVALID_CHECKOUT_DETAILS');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'no-at-sign']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'a bad delegate email → INVALID_CHECKOUT_DETAILS');

select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'DELEGATE_COUNT', 'one delegate for two seats → DELEGATE_COUNT');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co', 'b@x.co', 'c@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'DELEGATE_COUNT', 'three delegates for two seats → DELEGATE_COUNT');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_sub),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Standard', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'DELEGATE_COUNT', 'delegates for a ticket type not in the order → DELEGATE_COUNT');

select throws_ok(
  $$ select public.submit_checkout_details(gen_random_uuid(),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'ORDER_NOT_FOUND', 'an unknown order → ORDER_NOT_FOUND');
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_exp),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Expiry', array['a@x.co', 'b@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'ORDER_NOT_PENDING', 'an expired order → ORDER_NOT_PENDING');

-- A pending order whose hold lapsed (the cron has not run yet)
create temp table t_lapsed as
select (public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Details', 1)) ->> 'order_id')::uuid as id;
update public.orders set hold_expires_at = now() - interval '1 minute' where id = (select id from t_lapsed);
select throws_ok(
  $$ select public.submit_checkout_details((select id from t_lapsed),
       '{"first_name": "Nomsa", "last_name": "Khumalo", "email": "nomsa@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['a@x.co']), '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'P0001', 'HOLD_EXPIRED', 'a lapsed hold → HOLD_EXPIRED');

-- ---------------------------------------------------------------------------
-- find_or_create_delegate links a confirmed account with the same email
-- (AD-16); an unconfirmed account is not linked
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000e02c1', 'Linked.Buyer@Example.com', now());
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000e02c2', 'unconfirmed.seat@example.com');

create temp table t_link as
select (public.create_checkout_order(pgtap_e02c.line('pgTAP E02 Details', 1)) ->> 'order_id')::uuid as id;
select lives_ok(
  $$ select public.submit_checkout_details((select id from t_link),
       '{"first_name": "Linked", "last_name": "Buyer", "email": "linked.buyer@example.com"}'::jsonb,
       pgtap_e02c.seats('pgTAP E02 Details', array['unconfirmed.seat@example.com']),
       '{"given": true, "wording_version": "checkout-v1"}'::jsonb) $$,
  'a buyer with a confirmed account checks out'
);
select results_eq(
  $$ select user_id, linked_at is not null from public.delegates where email = 'linked.buyer@example.com' $$,
  $$ values ('00000000-0000-4000-8000-0000000e02c1'::uuid, true) $$,
  'the buyer''s new delegate is linked to the confirmed account with that email'
);
select results_eq(
  $$ select actor_kind, job, changed_fields from public.audit_log
      where action = 'link_delegate'
        and entity_id = (select id::text from public.delegates where email = 'linked.buyer@example.com') $$,
  $$ values ('system'::text, 'guest-checkout'::text, array['user_id', 'linked_at']::text[]) $$,
  'the link writes one link_delegate audit row'
);
select is((select user_id from public.delegates where email = 'unconfirmed.seat@example.com'), null,
  'a delegate whose account is unconfirmed is not linked');

-- Called directly (as the owner): trims and lower-cases, never changes a row
create temp table t_direct as select public.find_or_create_delegate(' Direct@Example.com ', ' Dee ', '', null, 'pgtap') as id;
select results_eq(
  $$ select email, first_name, last_name, phone from public.delegates where id = (select id from t_direct) $$,
  $$ values ('direct@example.com'::text, 'Dee'::text, null::text, null::text) $$,
  'find_or_create_delegate creates one delegate per trimmed, lower-cased email'
);
select is(public.find_or_create_delegate('direct@example.com', 'Other', 'Name', '0820000000', 'pgtap'), (select id from t_direct),
  'the same email finds the same delegate');
select is((select first_name from public.delegates where id = (select id from t_direct)), 'Dee', 'and does not change it');
select throws_ok($$ select public.find_or_create_delegate('  ', 'X', 'Y', null, 'pgtap') $$,
  'P0001', 'INVALID_CHECKOUT_DETAILS', 'an empty email → INVALID_CHECKOUT_DETAILS');

-- ---------------------------------------------------------------------------
-- Consents are append-only (AD-26, INV-10), even for the owner
-- ---------------------------------------------------------------------------
select throws_ok($$ update public.consents set status = 'given' where order_id = (select id from t_sub) $$,
  'P0001', 'CONSENTS_APPEND_ONLY', 'update consents raises CONSENTS_APPEND_ONLY');
select throws_ok($$ delete from public.consents where order_id = (select id from t_sub) $$,
  'P0001', 'CONSENTS_APPEND_ONLY', 'delete from consents raises CONSENTS_APPEND_ONLY');
select throws_ok($$ truncate public.consents $$,
  'P0001', 'CONSENTS_APPEND_ONLY', 'truncate consents raises CONSENTS_APPEND_ONLY');
select throws_ok(
  $$ insert into public.consents (delegate_id, purpose, status, wording_version, source)
     select id, 'marketing', 'given', 'v1', 'checkout' from public.delegates where email = 'a@x.co' $$,
  '23514', null, 'an unknown consent purpose is refused');

-- Server only (AD-27)
set local role authenticated;
select throws_ok($$ select public.create_checkout_order('[{"ticket_type_id": 1, "quantity": 1}]'::jsonb) $$, '42501', null,
  'authenticated cannot call create_checkout_order');
reset role;
set local role anon;
select throws_ok($$ select public.submit_checkout_details(gen_random_uuid(), '{}'::jsonb, '[]'::jsonb, '{}'::jsonb) $$, '42501', null,
  'anon cannot call submit_checkout_details');
reset role;

select * from finish();
rollback;
