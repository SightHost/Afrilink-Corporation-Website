-- pgTAP: E01 delegates and My Tickets (INV-7, INV-9, AD-16, AD-20, AD-27;
-- E01-REQ-15, 16, 17, 19, 20; OKR-3).
--
-- Structure; the email key; the pay step creating and linking the buyer's
-- delegate (E02 replaced the paid-order trigger with find_or_create_delegate,
-- called by submit_checkout_details); the confirm-email link and its audit
-- row; an unconfirmed
-- account is not linked; an email change unlinks and relinks; the
-- can_see_ticket truth table; my_tickets hides void tickets in the list and
-- returns one by id; record_portal_action; update_my_details.
-- Run with `npx supabase test db` against the local stack (Docker).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
select has_table('public', 'delegates', 'delegates table exists');
select columns_are('public', 'delegates', array[
  'id', 'email', 'first_name', 'last_name', 'phone', 'job_title', 'company', 'user_id', 'linked_at',
  'created_at', 'updated_at'
], 'delegates has the E01 columns (no consent fields: E02)');
select col_is_unique('public', 'delegates', 'email', 'one delegate per email (AD-16)');
select col_is_unique('public', 'delegates', 'user_id', 'one delegate per account');
select fk_ok('public', 'delegates', 'user_id', 'auth', 'users', 'id');

select has_table('public', 'portal_actions', 'portal_actions table exists');
select columns_are('public', 'portal_actions', array[
  'id', 'occurred_at', 'user_id', 'delegate_id', 'action', 'ticket_id'
], 'portal_actions holds ids only (AD-26)');
select fk_ok('public', 'portal_actions', 'delegate_id', 'public', 'delegates', 'id');
select fk_ok('public', 'portal_actions', 'ticket_id', 'public', 'tickets', 'id');

select has_column('public', 'tickets', 'delegate_id', 'tickets.delegate_id exists');
select has_column('public', 'tickets', 'voided_at', 'tickets.voided_at exists');
select col_is_null('public', 'tickets', 'delegate_id', 'tickets.delegate_id is nullable (legacy tickets)');
select fk_ok('public', 'tickets', 'delegate_id', 'public', 'delegates', 'id');
select has_index('public', 'tickets', 'tickets_delegate_idx', 'tickets delegate index exists');
select has_index('public', 'orders', 'orders_buyer_email_idx', 'orders buyer_email index exists');

select ok((select relrowsecurity from pg_class where oid = 'public.delegates'::regclass), 'RLS is on for delegates');
select ok((select relrowsecurity from pg_class where oid = 'public.portal_actions'::regclass), 'RLS is on for portal_actions');
select policies_are('public', 'delegates', array['delegates read own record', 'event team reads delegates'],
  'delegates has the two read policies');
select policies_are('public', 'portal_actions', array['event team reads portal actions'],
  'portal_actions has the event team read policy');
select policies_are('public', 'tickets', array['finance and event team read tickets', 'people read tickets they may see'],
  'tickets has the staff policy and the can_see_ticket policy');

select has_trigger('public', 'delegates', 'delegates_audit_manual_edit', 'delegates has the manual-edit trigger');
-- E02 (20261216000000_e02_orders.sql) drops the paid-order trigger and its
-- function: the buyer's delegate is created at the pay step instead
select hasnt_trigger('public', 'orders', 'orders_sync_buyer_delegate', 'the paid-order delegate trigger is dropped by E02');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname = 'sync_buyer_delegate'),
  'sync_buyer_delegate is dropped by E02');
select has_trigger('auth', 'users', 'auth_users_sync_delegate_link', 'auth.users has the delegate link trigger');

create temp table t_fns (sig regprocedure, writes boolean, granted boolean);
insert into t_fns values
  ('public.can_see_ticket(uuid)', false, true),
  ('public.my_tickets(uuid)', false, true),
  ('public.record_portal_action(text, uuid)', true, true),
  ('public.update_my_details(text, text, text, text, text)', true, true),
  ('public.split_buyer_name(text)', false, false),
  ('public.sync_delegate_link()', true, false),
  ('public.find_or_create_delegate(text, text, text, text, text)', true, false);

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig)) from t_fns;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig)) from t_fns;
select ok((select 'app.via_fn=on' = any(proconfig) from pg_proc where oid = sig), format('%s marks portal-function context', sig))
  from t_fns where writes;
select ok(has_function_privilege('authenticated', sig, 'execute'), format('authenticated can execute %s', sig))
  from t_fns where granted;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_fns, unnest(array['anon']) as r where granted;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute internal %s', r, sig))
  from t_fns, unnest(array['anon', 'authenticated', 'service_role']) as r where not granted;

select ok(not has_table_privilege(r, format('public.%I', t), p), format('%s holds no %s on %s', r, p, t))
  from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['delegates', 'portal_actions']) as t,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;
select ok(not has_table_privilege('anon', format('public.%I', t), 'select'), format('anon cannot select %s', t))
  from unnest(array['delegates', 'portal_actions']) as t;

-- ---------------------------------------------------------------------------
-- Email key (AD-16)
-- ---------------------------------------------------------------------------
select throws_ok($$ insert into public.delegates (email) values ('Mixed@Example.com') $$, '23514', null,
  'a delegate email must be lower-case');
select throws_ok($$ insert into public.delegates (email) values (' padded@example.com') $$, '23514', null,
  'a delegate email must be trimmed');
select throws_ok($$ insert into public.delegates (email) values ('') $$, '23514', null,
  'a delegate email cannot be empty');

-- ---------------------------------------------------------------------------
-- Fixtures: an event with one ticket type; ids kept in a schema the test
-- roles can read.
-- ---------------------------------------------------------------------------
insert into public.events (slug, title, venue, city, starts_at, published)
values ('pgtap-delegates', 'pgTAP Delegates Summit', 'Hall A', 'Johannesburg', now() + interval '30 days', true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP Delegate Pass', 10000, 50 from public.events where slug = 'pgtap-delegates';

create schema pgtap_e01_del;
grant usage on schema pgtap_e01_del to authenticated;
create table pgtap_e01_del.ids (k text primary key, v uuid);
grant select on pgtap_e01_del.ids to authenticated;

create function pgtap_e01_del.id(p_k text) returns uuid
language sql stable as $f$ select v from pgtap_e01_del.ids where k = p_k $f$;
grant execute on function pgtap_e01_del.id(text) to authenticated;

-- Checkout helpers (E02): hold seats of the pass, name them, pay
create function pgtap_e01_del.hold(p_qty int) returns uuid
language sql volatile as $f$
  select (public.create_checkout_order(jsonb_build_array(jsonb_build_object(
            'ticket_type_id', (select id from public.ticket_types where name = 'pgTAP Delegate Pass'),
            'quantity', p_qty))) ->> 'order_id')::uuid
$f$;
-- Seat n is named "Seat <n>" with the n-th email; an existing delegate keeps
-- their own name (find_or_create_delegate never changes a row)
create function pgtap_e01_del.details(p_order uuid, p_first text, p_last text, p_email text, p_phone text, p_seats text[])
returns void language plpgsql volatile as $f$
begin
  perform public.submit_checkout_details(
    p_order,
    jsonb_build_object('first_name', p_first, 'last_name', p_last, 'email', p_email, 'phone', p_phone),
    (select jsonb_agg(jsonb_build_object(
              'ticket_type_id', (select id from public.ticket_types where name = 'pgTAP Delegate Pass'),
              'first_name', 'Seat', 'last_name', s.n::text, 'email', s.email) order by s.n)
       from unnest(p_seats) with ordinality as s(email, n)),
    '{"given": false, "wording_version": "pgtap-v1"}'::jsonb);
end $f$;
create function pgtap_e01_del.pay(p_order uuid, p_ref text) returns void
language plpgsql volatile as $f$
begin
  perform public.apply_payment(p_order, 'payfast', p_ref, (select amount_cents from public.orders where id = p_order), 0);
end $f$;

-- Users: Thandi (account created unconfirmed, confirmed later), Sipho
-- (confirmed before paying), a plain signed-in user with no delegate.
insert into pgtap_e01_del.ids values
  ('u_thandi', '00000000-0000-4000-8000-00000000d101'),
  ('u_sipho',  '00000000-0000-4000-8000-00000000d102'),
  ('u_plain',  '00000000-0000-4000-8000-00000000d103');

-- ---------------------------------------------------------------------------
-- Pay step → buyer delegate (E01-REQ-17). Before E02 the delegate was made
-- when the order became paid (sync_buyer_delegate); since E02 the pay step
-- (submit_checkout_details → find_or_create_delegate) makes it, with the
-- first and last name as entered (no name split), job guest-checkout.
-- Thandi names herself on her first order's seat.
-- ---------------------------------------------------------------------------
insert into pgtap_e01_del.ids select 'o_thandi', pgtap_e01_del.hold(1);

select is((select count(*)::int from public.delegates where email = 'thandi@example.com'), 0,
  'holding seats creates no delegate');

select lives_ok(
  $$ select pgtap_e01_del.details(pgtap_e01_del.id('o_thandi'), 'Thandi', 'Mokoena Dube', ' Thandi@Example.com ',
                                  ' 082 000 0001 ', array['thandi@example.com']) $$,
  'Thandi submits her details and names herself');
select results_eq(
  $$ select email, first_name, last_name, phone, user_id from public.delegates where email = 'thandi@example.com' $$,
  $$ values ('thandi@example.com'::text, 'Thandi'::text, 'Mokoena Dube'::text, '082 000 0001'::text, null::uuid) $$,
  'the pay step creates the buyer''s delegate from the lower-cased email, name and phone; no account, so not linked'
);
insert into pgtap_e01_del.ids select 'd_thandi', id from public.delegates where email = 'thandi@example.com';
select results_eq(
  $$ select action, actor_kind, job, source from public.audit_log
      where entity = 'delegates' and entity_id = (select v::text from pgtap_e01_del.ids where k = 'd_thandi') $$,
  $$ values ('create_delegate'::text, 'system'::text, 'guest-checkout'::text, 'function'::text) $$,
  'creating the buyer delegate writes one create_delegate audit row and no sql row'
);
select is((select buyer_delegate_id from public.orders where id = pgtap_e01_del.id('o_thandi')), pgtap_e01_del.id('d_thandi'),
  'the order points at the buyer''s delegate');

select lives_ok($$ select pgtap_e01_del.pay(pgtap_e01_del.id('o_thandi'), 'pf-del-1') $$, 'Thandi pays');
insert into pgtap_e01_del.ids select 't_bought', id from public.tickets where order_id = pgtap_e01_del.id('o_thandi');

-- A second order for the same email adds no delegate. Its seat is named to a
-- guest, so Thandi sees it only as the buyer.
insert into pgtap_e01_del.ids select 'o_thandi2', pgtap_e01_del.hold(1);
select lives_ok(
  $$ select pgtap_e01_del.details(pgtap_e01_del.id('o_thandi2'), 'T.', 'Mokoena', 'thandi@example.com', null,
                                  array['guest@example.com']) $$,
  'a second order for the same email');
select lives_ok($$ select pgtap_e01_del.pay(pgtap_e01_del.id('o_thandi2'), 'pf-del-2') $$, 'the second order is paid');
insert into pgtap_e01_del.ids select 't_bought2', id from public.tickets where order_id = pgtap_e01_del.id('o_thandi2');
select is((select count(*)::int from public.delegates where email = 'thandi@example.com'), 1,
  'a second paid order for the same email keeps one delegate');
select is((select first_name from public.delegates where email = 'thandi@example.com'), 'Thandi',
  'and does not overwrite the delegate''s details');

-- A pre-E02 ticket on that order: no delegate, no order line (as the E02
-- backfill leaves legacy tickets). Its holder is the order's buyer.
insert into public.tickets (order_id, ticket_type_id, gross_cents, vat_cents)
values (pgtap_e01_del.id('o_thandi2'), (select id from public.ticket_types where name = 'pgTAP Delegate Pass'), 10000, 1304);
insert into pgtap_e01_del.ids
select 't_legacy', id from public.tickets where order_id = pgtap_e01_del.id('o_thandi2') and delegate_id is null;

-- ---------------------------------------------------------------------------
-- Confirm-email link (E01-REQ-17)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values (pgtap_e01_del.id('u_thandi'), 'thandi@example.com');
select is((select user_id from public.delegates where email = 'thandi@example.com'), null,
  'an unconfirmed account is not linked');

update auth.users set email_confirmed_at = now() where id = pgtap_e01_del.id('u_thandi');
select is((select user_id from public.delegates where email = 'thandi@example.com'), pgtap_e01_del.id('u_thandi'),
  'confirming the email links the account to the delegate');
select isnt((select linked_at from public.delegates where email = 'thandi@example.com'), null, 'linked_at is set');
select results_eq(
  $$ select actor_kind, job, changed_fields from public.audit_log
      where action = 'link_delegate' and entity_id = (select v::text from pgtap_e01_del.ids where k = 'd_thandi') $$,
  $$ values ('system'::text, 'delegate-link'::text, array['user_id', 'linked_at']::text[]) $$,
  'one link_delegate audit row'
);

-- An unrelated update of the account changes nothing and writes nothing
update auth.users set email_confirmed_at = email_confirmed_at, raw_app_meta_data = '{}' where id = pgtap_e01_del.id('u_thandi');
select is((select count(*)::int from public.audit_log
            where action in ('link_delegate', 'unlink_delegate')
              and entity_id = (select v::text from pgtap_e01_del.ids where k = 'd_thandi')), 1,
  'an update that changes neither email nor confirmation writes no link row');

-- ---------------------------------------------------------------------------
-- Confirmed account before paying (E01-REQ-17). E02 asks for first and last
-- name separately, so the old one-word-name case (no last name) is gone.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values (pgtap_e01_del.id('u_sipho'), 'sipho@example.com', now());
insert into pgtap_e01_del.ids select 'o_sipho', pgtap_e01_del.hold(1);
select lives_ok(
  $$ select pgtap_e01_del.details(pgtap_e01_del.id('o_sipho'), 'Sipho', 'Dlamini', 'sipho@example.com', null,
                                  array['sipho@example.com']) $$,
  'Sipho submits his details');
select lives_ok($$ select pgtap_e01_del.pay(pgtap_e01_del.id('o_sipho'), 'pf-del-3') $$, 'Sipho pays');
insert into pgtap_e01_del.ids select 't_sipho', id from public.tickets where order_id = pgtap_e01_del.id('o_sipho');
insert into pgtap_e01_del.ids select 'd_sipho', id from public.delegates where email = 'sipho@example.com';

select results_eq(
  $$ select first_name, last_name, user_id from public.delegates where email = 'sipho@example.com' $$,
  $$ values ('Sipho'::text, 'Dlamini'::text, '00000000-0000-4000-8000-00000000d102'::uuid) $$,
  'buying with a confirmed account''s email creates and links the delegate'
);
select results_eq(
  $$ select actor_kind, job, changed_fields from public.audit_log
      where action = 'link_delegate' and entity_id = (select v::text from pgtap_e01_del.ids where k = 'd_sipho') $$,
  $$ values ('system'::text, 'guest-checkout'::text, array['user_id', 'linked_at']::text[]) $$,
  'the pay-step link writes one link_delegate audit row'
);

-- ---------------------------------------------------------------------------
-- Tickets for the truth table (E01-REQ-15): another buyer's order with two
-- seats, both named to Thandi (E02 names seats at checkout; E01 set
-- delegate_id by hand), one of them then voided.
-- ---------------------------------------------------------------------------
insert into pgtap_e01_del.ids select 'o_other', pgtap_e01_del.hold(2);
select lives_ok(
  $$ select pgtap_e01_del.details(pgtap_e01_del.id('o_other'), 'Office', 'Manager', 'office@example.com', null,
                                  array['thandi@example.com', 'Thandi@Example.com']) $$,
  'an office manager names Thandi on both seats');
select lives_ok($$ select pgtap_e01_del.pay(pgtap_e01_del.id('o_other'), 'pf-del-4') $$, 'the office order is paid');
insert into pgtap_e01_del.ids
select 't_named', id from public.tickets where order_id = pgtap_e01_del.id('o_other') order by id limit 1;
insert into pgtap_e01_del.ids
select 't_void', id from public.tickets where order_id = pgtap_e01_del.id('o_other') order by id desc limit 1;
select is((select count(*)::int from public.tickets where order_id = pgtap_e01_del.id('o_other')
            and delegate_id = pgtap_e01_del.id('d_thandi')), 2, 'both office tickets name Thandi''s delegate');
update public.tickets set voided_at = now() where id = pgtap_e01_del.id('t_void');
-- An unpaid order bought by Thandi, with a ticket row added by hand
insert into pgtap_e01_del.ids select 'o_pending', pgtap_e01_del.hold(1);
select lives_ok(
  $$ select pgtap_e01_del.details(pgtap_e01_del.id('o_pending'), 'Thandi', 'Mokoena', 'thandi@example.com', null,
                                  array['pending-seat@example.com']) $$,
  'Thandi starts an order she does not pay');
insert into public.tickets (order_id, ticket_type_id, gross_cents, vat_cents)
values (pgtap_e01_del.id('o_pending'), (select id from public.ticket_types where name = 'pgTAP Delegate Pass'), 10000, 1304);
insert into pgtap_e01_del.ids select 't_unpaid', t.id from public.tickets t where t.order_id = pgtap_e01_del.id('o_pending');

insert into auth.users (id, email, email_confirmed_at) values (pgtap_e01_del.id('u_plain'), 'plain-del@example.com', now());

-- ---------------------------------------------------------------------------
-- can_see_ticket truth table (E01-REQ-16, AD-16)
-- ---------------------------------------------------------------------------
set local role authenticated;

set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000d101","role":"authenticated"}';
select is(public.can_see_ticket(pgtap_e01_del.id('t_bought')), true, 'the buyer sees a ticket on their order named to herself');
select is(public.can_see_ticket(pgtap_e01_del.id('t_bought2')), true, 'the buyer sees a ticket on their order named to someone else');
select is(public.can_see_ticket(pgtap_e01_del.id('t_legacy')), true, 'the buyer sees a legacy (unnamed) ticket on their order');
select is(public.can_see_ticket(pgtap_e01_del.id('t_named')), true, 'the named delegate sees a ticket on someone else''s order');
select is(public.can_see_ticket(pgtap_e01_del.id('t_void')), true, 'the named delegate can still see their void ticket');
select is(public.can_see_ticket(pgtap_e01_del.id('t_sipho')), false, 'a delegate cannot see a stranger''s ticket');
select is(public.can_see_ticket(gen_random_uuid()), false, 'an unknown ticket id → false');

select results_eq(
  $$ select id, state, holder_name, ticket_type, event_title, event_venue, event_city from public.my_tickets() $$,
  $$ select * from (values
       (pgtap_e01_del.id('t_bought'), 'active'::text, 'Thandi Mokoena Dube'::text, 'pgTAP Delegate Pass'::text,
        'pgTAP Delegates Summit'::text, 'Hall A'::text, 'Johannesburg'::text),
       (pgtap_e01_del.id('t_bought2'), 'active'::text, 'Seat 1'::text, 'pgTAP Delegate Pass'::text,
        'pgTAP Delegates Summit'::text, 'Hall A'::text, 'Johannesburg'::text),
       (pgtap_e01_del.id('t_legacy'), 'active'::text, 'T. Mokoena'::text, 'pgTAP Delegate Pass'::text,
        'pgTAP Delegates Summit'::text, 'Hall A'::text, 'Johannesburg'::text),
       (pgtap_e01_del.id('t_named'), 'active'::text, 'Thandi Mokoena Dube'::text, 'pgTAP Delegate Pass'::text,
        'pgTAP Delegates Summit'::text, 'Hall A'::text, 'Johannesburg'::text)
     ) v(id, state, holder, tt, title, venue, city)
     order by (select created_at from public.tickets t where t.id = v.id), v.id $$,
  'my_tickets lists the live named tickets and the bought ones (holder: the named delegate, else the buyer name); not the void one, nor the unpaid order''s'
);
select results_eq(
  $$ select id, state from public.my_tickets(pgtap_e01_del.id('t_void')) $$,
  $$ values (pgtap_e01_del.id('t_void'), 'void'::text) $$,
  'my_tickets(id) returns a void ticket by id, with state void'
);
select is_empty($$ select * from public.my_tickets(pgtap_e01_del.id('t_sipho')) $$, 'my_tickets(other''s id) → no row');
select is_empty($$ select * from public.my_tickets(pgtap_e01_del.id('t_unpaid')) $$, 'my_tickets(unpaid order''s ticket) → no row');
select is_empty($$ select * from public.my_tickets(gen_random_uuid()) $$, 'my_tickets(unknown id) → no row');

-- RLS on tickets and delegates for a linked delegate
select is((select count(*)::int from public.tickets), 6,
  'Thandi selects exactly the tickets can_see_ticket allows (bought x2, legacy, named, void, unpaid)');
select is((select count(*)::int from public.delegates), 1, 'Thandi selects only her own delegate row');
select is((select count(*)::int from public.portal_actions), 0, 'a delegate cannot read portal_actions');

-- ---------------------------------------------------------------------------
-- record_portal_action (E01-REQ-20, OKR-3)
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.record_portal_action('tickets_listed') $$, 'tickets_listed is recorded');
select lives_ok($$ select public.record_portal_action('ticket_viewed', pgtap_e01_del.id('t_named')) $$,
  'ticket_viewed of a visible ticket is recorded');
select throws_ok($$ select public.record_portal_action('ticket_viewed', pgtap_e01_del.id('t_sipho')) $$,
  'P0001', 'FORBIDDEN', 'ticket_viewed of another person''s ticket → FORBIDDEN');
select throws_ok($$ select public.record_portal_action('ticket_viewed', null) $$,
  'P0001', 'FORBIDDEN', 'ticket_viewed without a ticket → FORBIDDEN');
select throws_ok($$ select public.record_portal_action('details_saved') $$,
  'P0001', 'INVALID_ACTION', 'details_saved is only written by update_my_details');
select throws_ok($$ select public.record_portal_action('bogus') $$,
  'P0001', 'INVALID_ACTION', 'an unknown action → INVALID_ACTION');

-- The plain signed-in user has no delegate
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000d103","role":"authenticated"}';
select throws_ok($$ select public.record_portal_action('tickets_listed') $$,
  'P0001', 'FORBIDDEN', 'no linked delegate → FORBIDDEN');
select throws_ok($$ select public.record_portal_action('bogus') $$,
  'P0001', 'FORBIDDEN', 'the caller is checked before the action');
select is(public.can_see_ticket(pgtap_e01_del.id('t_bought')), false, 'a plain user sees no ticket');
select is_empty($$ select * from public.my_tickets() $$, 'a plain user has no tickets');
select is((select count(*)::int from public.tickets), 0, 'a plain user selects no tickets');
select is((select count(*)::int from public.delegates), 0, 'a plain user selects no delegates');
select throws_ok($$ select public.update_my_details('Plain', 'User') $$,
  'P0001', 'FORBIDDEN', 'update_my_details without a delegate → FORBIDDEN');

-- No session at all
set local "request.jwt.claims" to '{"role":"authenticated"}';
select is(public.can_see_ticket(pgtap_e01_del.id('t_bought')), false, 'no session → can_see_ticket is false');
reset role;

select results_eq(
  $$ select user_id, delegate_id, action, ticket_id from public.portal_actions order by id $$,
  $$ values
       ('00000000-0000-4000-8000-00000000d101'::uuid, pgtap_e01_del.id('d_thandi'), 'tickets_listed'::text, null::uuid),
       ('00000000-0000-4000-8000-00000000d101'::uuid, pgtap_e01_del.id('d_thandi'), 'ticket_viewed'::text, pgtap_e01_del.id('t_named')) $$,
  'one portal_actions row per recorded action, ids only (E01-REQ-20)'
);

-- ---------------------------------------------------------------------------
-- update_my_details (E01-REQ-19)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000d101","role":"authenticated"}';

select results_eq(
  $$ select email, first_name, last_name, phone, job_title, company
       from public.update_my_details(' Thandi ', 'Mokoena', '+27 82 000-0001', 'Project manager', '') $$,
  $$ values ('thandi@example.com'::text, 'Thandi'::text, 'Mokoena'::text, '+27 82 000-0001'::text,
             'Project manager'::text, null::text) $$,
  'update_my_details trims, stores empty as null, keeps the email and returns the row'
);
select throws_ok($$ select public.update_my_details('', 'Mokoena') $$, 'P0001', 'INVALID_DETAILS', 'a first name is required');
select throws_ok($$ select public.update_my_details('Thandi', '   ') $$, 'P0001', 'INVALID_DETAILS', 'a last name is required');
select throws_ok($$ select public.update_my_details(repeat('x', 101), 'Mokoena') $$, 'P0001', 'INVALID_DETAILS',
  'a first name over 100 characters is refused');
select throws_ok($$ select public.update_my_details('Thandi', 'Mokoena', 'call me') $$, 'P0001', 'INVALID_DETAILS',
  'a phone with letters is refused');
select throws_ok($$ select public.update_my_details('Thandi', 'Mokoena', '123') $$, 'P0001', 'INVALID_DETAILS',
  'a phone under 6 characters is refused');
select throws_ok($$ select public.update_my_details('Thandi', 'Mokoena', null, repeat('x', 121)) $$, 'P0001', 'INVALID_DETAILS',
  'a job title over 120 characters is refused');
select throws_ok($$ select public.update_my_details('Thandi', 'Mokoena', null, null, repeat('x', 121)) $$, 'P0001', 'INVALID_DETAILS',
  'a company over 120 characters is refused');
-- Saving the same values again: no field changed
select lives_ok($$ select public.update_my_details('Thandi', 'Mokoena', '+27 82 000-0001', 'Project manager', null) $$,
  'saving unchanged details works');
reset role;

select results_eq(
  $$ select actor_kind, actor_id, job, source, changed_fields from public.audit_log
      where action = 'update_my_details' order by id $$,
  $$ values ('user'::text, '00000000-0000-4000-8000-00000000d101'::uuid, 'portal'::text, 'function'::text,
             array['last_name', 'phone', 'job_title']::text[]) $$,
  'one audit row naming only the changed fields; an unchanged save writes none'
);
select is((select count(*)::int from public.audit_log where entity = 'delegates' and source = 'sql'
             and entity_id = (select v::text from pgtap_e01_del.ids where k = 'd_thandi')), 0,
  'the function update is not flagged as a manual edit');
select is((select count(*)::int from public.portal_actions where action = 'details_saved'), 2,
  'each save writes one details_saved action');
select results_eq(
  $$ select first_name, last_name, phone from public.delegates where email = 'sipho@example.com' $$,
  $$ values ('Sipho'::text, 'Dlamini'::text, null::text) $$,
  'another delegate''s row is untouched'
);

-- ---------------------------------------------------------------------------
-- Email change (E01-REQ-17, AD-16): the link follows the verified email,
-- never the delegate. Sipho changes his account email to one that already
-- has a delegate.
-- ---------------------------------------------------------------------------
insert into public.delegates (email, first_name) values ('sipho.new@example.com', 'Sipho');
insert into pgtap_e01_del.ids select 'd_sipho_new', id from public.delegates where email = 'sipho.new@example.com';

update auth.users set email = 'Sipho.New@Example.com' where id = pgtap_e01_del.id('u_sipho');
select is((select user_id from public.delegates where email = 'sipho@example.com'), null,
  'the old delegate is unlinked');
select is((select user_id from public.delegates where email = 'sipho.new@example.com'), pgtap_e01_del.id('u_sipho'),
  'the delegate of the new verified email is linked');
select is((select count(*)::int from public.delegates where email in ('sipho@example.com', 'sipho.new@example.com')), 2,
  'no delegate''s email changed');
select is((select count(*)::int from public.audit_log
            where action = 'unlink_delegate' and entity_id = (select v::text from pgtap_e01_del.ids where k = 'd_sipho')), 1,
  'the unlink is audited');

-- Changing to an email with no delegate leaves the account unlinked
update auth.users set email = 'sipho.third@example.com' where id = pgtap_e01_del.id('u_sipho');
select is((select count(*)::int from public.delegates where user_id = pgtap_e01_del.id('u_sipho')), 0,
  'an email with no delegate leaves the account unlinked');

-- Losing confirmation unlinks
update auth.users set email_confirmed_at = null where id = pgtap_e01_del.id('u_thandi');
select is((select user_id from public.delegates where email = 'thandi@example.com'), null,
  'an unconfirmed account loses its link');

-- OKR-3 query shape: counts per action, no personal data column
select results_eq(
  $$ select action, count(*)::int from public.portal_actions group by action order by action $$,
  $$ values ('details_saved'::text, 2), ('ticket_viewed'::text, 1), ('tickets_listed'::text, 1) $$,
  'OKR-3: select action, count(*) from portal_actions group by action'
);

select * from finish();
rollback;
