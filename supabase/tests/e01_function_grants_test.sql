-- pgTAP: pre-ship gate 5, function grants (INV-7, AD-27; E01-REQ-12).
-- Email sign-up is open, so any visitor can hold `authenticated` and call
-- /rest/v1/rpc/* directly. This test lists every function in `public` that
-- authenticated can execute and requires it to equal the set tested below.
-- Each one is called as a plain signed-in user (no role rows) and must raise
-- FORBIDDEN. The allowlisted self-reads return only the caller's own data:
-- has_role (own roles → false), can_see_ticket (false) and my_tickets
-- (no rows) for a user with no linked delegate.
--
-- A new function granted to authenticated makes the set check fail until a
-- FORBIDDEN check for it is added here (and its grant is deliberate).
-- E02 (20261216000000_e02_orders.sql, 20261216010000_e02_payments.sql,
-- 20261216020000_e02_consent.sql) adds no function for authenticated: its
-- callables are service_role-only and its helpers are granted to nobody
-- (available_seats: service_role, for the ticket_availability view). The set
-- below is unchanged; the E02 functions are checked as out of reach.
-- E02 story 3 (20261217000000_e02_documents.sql) adds one: can_read_document,
-- a self-read that is false for a user with no role and no linked delegate.
-- Run with `npx supabase test db` against the local stack (Docker).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- Signature text: name(identity arguments), e.g. "grant_role(p_user_id uuid, ...)"
select set_eq(
  $$ select format('%s(%s)', p.proname, pg_get_function_identity_arguments(p.oid))
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') $$,
  $$ values ('has_role(p_role text, p_event_id bigint)'),
            ('grant_role(p_user_id uuid, p_role text, p_event_id bigint)'),
            ('revoke_role(p_user_id uuid, p_role text, p_event_id bigint)'),
            ('admin_ops_status()'),
            ('can_see_ticket(p_ticket_id uuid)'),
            ('can_read_document(p_document_id uuid)'),
            ('my_tickets(p_ticket_id uuid)'),
            ('record_portal_action(p_action text, p_ticket_id uuid)'),
            ('update_my_details(p_first_name text, p_last_name text, p_phone text, p_job_title text, p_company text)') $$,
  'authenticated can execute exactly the tested public functions'
);

select is_empty(
  $$ select format('%s(%s)', p.proname, pg_get_function_identity_arguments(p.oid))
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') $$,
  'anon can execute no public function'
);

-- A plain signed-in user: an auth.users row with no user_roles rows
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000e3b1', 'grants-plain@example.com');
insert into public.events (slug, title, starts_at, published)
values ('pgtap-grants-event', 'pgTAP grants', now() + interval '30 days', true);

create schema pgtap_e01_grants;
grant usage on schema pgtap_e01_grants to authenticated;
create table pgtap_e01_grants.ev as select id from public.events where slug = 'pgtap-grants-event';
grant select on pgtap_e01_grants.ev to authenticated;

-- A paid ticket bought with, and named to, the plain user's email: still
-- invisible, since the plain user's account is unconfirmed and so has no
-- linked delegate. E02: hold -> details -> apply_payment (was create_order ->
-- complete_order).
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP grants General', 10000, 10 from pgtap_e01_grants.ev;
create table pgtap_e01_grants.ord as
select (public.create_checkout_order(jsonb_build_array(jsonb_build_object(
          'ticket_type_id', (select id from public.ticket_types where name = 'pgTAP grants General'),
          'quantity', 1))) ->> 'order_id')::uuid as id;
grant select on pgtap_e01_grants.ord to authenticated;
select lives_ok(
  $$ select public.submit_checkout_details(
       (select id from pgtap_e01_grants.ord),
       '{"first_name": "Grants", "last_name": "Plain", "email": "grants-plain@example.com"}'::jsonb,
       jsonb_build_array(jsonb_build_object(
         'ticket_type_id', (select id from public.ticket_types where name = 'pgTAP grants General'),
         'first_name', 'Grants', 'last_name', 'Plain', 'email', 'grants-plain@example.com')),
       '{"given": false, "wording_version": "pgtap-v1"}'::jsonb) $$,
  'fixture: the plain user''s email buys and is named on a ticket');
select lives_ok(
  $$ select public.apply_payment((select id from pgtap_e01_grants.ord), 'payfast', 'pf-grants-1', 10000, 0) $$,
  'fixture: the order is paid');
-- ...and its tax invoice (E02 story 3)
create table pgtap_e01_grants.doc as
select id from public.documents where order_id = (select id from pgtap_e01_grants.ord);
grant select on pgtap_e01_grants.doc to authenticated;
select is((select count(*)::int from pgtap_e01_grants.doc), 1, 'fixture: the payment issued one tax invoice');
create table pgtap_e01_grants.tk as
select id from public.tickets where order_id = (select id from pgtap_e01_grants.ord);
grant select on pgtap_e01_grants.tk to authenticated;
select is((select count(*)::int from pgtap_e01_grants.tk), 1, 'fixture: one paid ticket');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e3b1","role":"authenticated"}';

-- Mutating and admin functions: FORBIDDEN before anything else is checked
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e3b1', 'admin') $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot grant themself admin');
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e3b1', 'checkin_staff', (select id from pgtap_e01_grants.ev)) $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot grant themself check-in for an event');
select throws_ok($$ select public.grant_role(null, null, null) $$,
  'P0001', 'FORBIDDEN', 'grant_role checks the caller before validating arguments');
select throws_ok($$ select public.revoke_role('00000000-0000-4000-8000-00000000e3b1', 'delegate') $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot revoke a role');
select throws_ok($$ select public.revoke_role(null, null, null) $$,
  'P0001', 'FORBIDDEN', 'revoke_role checks the caller before validating arguments');
select throws_ok($$ select public.admin_ops_status() $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot read admin_ops_status');
select throws_ok($$ select public.record_portal_action('tickets_listed') $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot record a portal action');
select throws_ok($$ select public.record_portal_action('ticket_viewed', (select id from pgtap_e01_grants.tk)) $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot record a ticket view');
select throws_ok($$ select public.record_portal_action(null, null) $$,
  'P0001', 'FORBIDDEN', 'record_portal_action checks the caller before validating arguments');
select throws_ok($$ select public.update_my_details('Grants', 'Plain', null, null, null) $$,
  'P0001', 'FORBIDDEN', 'a plain user cannot update delegate details');
select throws_ok($$ select public.update_my_details(null, null, null, null, null) $$,
  'P0001', 'FORBIDDEN', 'update_my_details checks the caller before validating arguments');

-- The allowlisted self-read
select is(public.has_role('admin'), false, 'has_role(admin) is false for a plain user');
select is(public.has_role('checkin_staff', (select id from pgtap_e01_grants.ev)), false,
  'has_role(checkin_staff, event) is false for a plain user');
select is(public.has_role('delegate'), false, 'has_role(delegate) is false for a plain user');
select is(public.can_see_ticket((select id from pgtap_e01_grants.tk)), false,
  'can_see_ticket is false for a plain user, even for a ticket bought with their email');
select is(public.can_see_ticket(null), false, 'can_see_ticket(null) is false');
select is(public.can_read_document((select id from pgtap_e01_grants.doc)), false,
  'can_read_document is false for a plain user, even for the invoice of an order bought with their email');
select is(public.can_read_document(null), false, 'can_read_document(null) is false');
select is_empty($$ select id from public.documents $$, 'a plain user reads no documents');
select is_empty($$ select id from public.document_renders $$, 'a plain user reads no document renders');
select is_empty($$ select * from public.my_tickets() $$, 'my_tickets() returns no rows for a plain user');
select is_empty($$ select * from public.my_tickets((select id from pgtap_e01_grants.tk)) $$,
  'my_tickets(id) returns no row for a plain user');

-- Nothing changed
reset role;
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e3b1'), 0,
  'the plain user still holds no role');
select is((select count(*)::int from public.portal_actions), 0, 'no portal action was written');
select is((select count(*)::int from public.delegates where user_id = '00000000-0000-4000-8000-00000000e3b1'), 0,
  'the plain user is linked to no delegate');

-- Functions meant for the server stay out of reach (AD-27)
set local role authenticated;
select throws_ok($$ select public.outbox_status() $$, '42501', null, 'authenticated cannot call outbox_status');
select throws_ok($$ select public.custom_access_token_hook('{}'::jsonb) $$, '42501', null,
  'authenticated cannot call the access-token hook');
select throws_ok($$ select public.write_audit('x', 'x', 'x', '{}', 'x') $$, '42501', null,
  'authenticated cannot forge audit rows');
select throws_ok($$ select public.split_buyer_name('x') $$, '42501', null,
  'authenticated cannot call the internal name helper');
-- E02 server-only callables: refused at the grant, before the body runs
select throws_ok($$ select public.create_checkout_order('[]'::jsonb) $$, '42501', null,
  'authenticated cannot call create_checkout_order');
select throws_ok($$ select public.submit_checkout_details(gen_random_uuid(), '{}'::jsonb, '[]'::jsonb, '{}'::jsonb) $$, '42501', null,
  'authenticated cannot call submit_checkout_details');
select throws_ok($$ select public.apply_payment((select id from pgtap_e01_grants.ord), 'payfast', 'pf-forged', 10000, 0) $$, '42501', null,
  'authenticated cannot call apply_payment');
select throws_ok($$ select public.record_payment_notice('x', '127.0.0.1') $$, '42501', null,
  'authenticated cannot call record_payment_notice');
select throws_ok($$ select public.raise_finance_alert('x', 'y', null, null) $$, '42501', null,
  'authenticated cannot call raise_finance_alert');
select throws_ok($$ select public.find_or_create_delegate('x@example.com', 'X', 'Y', null, 'x') $$, '42501', null,
  'authenticated cannot call the internal delegate helper');
select throws_ok($$ select public.available_seats(1) $$, '42501', null,
  'authenticated cannot call available_seats');
select throws_ok($$ select public.issue_tax_invoice((select id from pgtap_e01_grants.ord), null, 1500, 'x') $$, '42501', null,
  'authenticated cannot call issue_tax_invoice');
select throws_ok($$ select public.pending_document_renders(5) $$, '42501', null,
  'authenticated cannot call pending_document_renders');
select throws_ok($$ select public.record_document_stored((select id from pgtap_e01_grants.doc), 'tax_invoice/x.pdf', 1, '/x') $$, '42501', null,
  'authenticated cannot call record_document_stored');
select throws_ok($$ select public.record_document_refused((select id from pgtap_e01_grants.doc), array['x']) $$, '42501', null,
  'authenticated cannot call record_document_refused');
reset role;

-- E02 functions: none executable by anon or authenticated, none by PUBLIC
create temp table t_e02_fns (sig regprocedure);
insert into t_e02_fns values
  ('public.create_checkout_order(jsonb, uuid)'),
  ('public.submit_checkout_details(uuid, jsonb, jsonb, jsonb)'),
  ('public.apply_payment(uuid, text, text, integer, integer, uuid)'),
  ('public.record_payment_notice(text, text)'),
  ('public.record_notice_result(uuid, uuid, text, text, jsonb, text, uuid)'),
  ('public.raise_finance_alert(text, text, uuid, jsonb)'),
  ('public.fail_order(uuid)'),
  ('public.expire_unpaid_orders()'),
  ('public.available_seats(bigint)'),
  ('public.setting(text)'),
  ('public.vat_rate_bp(timestamptz)'),
  ('public.vat_of(integer, integer)'),
  ('public.price_now(public.ticket_types, timestamptz)'),
  ('public.find_or_create_delegate(text, text, text, text, text)'),
  ('public.release_order_holds(uuid, text, text)'),
  ('public.consents_append_only()'),
  ('public.issue_tax_invoice(uuid, uuid, integer, text)'),
  ('public.pending_document_renders(integer)'),
  ('public.record_document_stored(uuid, text, integer, text)'),
  ('public.record_document_refused(uuid, text[])'),
  ('public.documents_immutable()');
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_e02_fns, unnest(array['anon', 'authenticated']) as r;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_e02_fns) and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the E02 functions'
);
-- The orders and tickets stayed as they were
select is((select status from public.orders where id = (select id from pgtap_e01_grants.ord)), 'paid', 'the order is still paid');
select is((select count(*)::int from public.payments where order_id = (select id from pgtap_e01_grants.ord)), 1,
  'no forged payment was recorded');

select * from finish();
rollback;
