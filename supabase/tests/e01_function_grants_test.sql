-- pgTAP: pre-ship gate 5, function grants (INV-7, AD-27; E01-REQ-12).
-- Email sign-up is open, so any visitor can hold `authenticated` and call
-- /rest/v1/rpc/* directly. This test lists every function in `public` that
-- authenticated can execute and requires it to equal the set tested below.
-- Each one is called as a plain signed-in user (no role rows) and must raise
-- FORBIDDEN. has_role is the only allowlisted self-read: it reads only the
-- caller's own roles and returns false.
--
-- A new function granted to authenticated makes the set check fail until a
-- FORBIDDEN check for it is added here (and its grant is deliberate).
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
            ('admin_ops_status()') $$,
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

-- The allowlisted self-read
select is(public.has_role('admin'), false, 'has_role(admin) is false for a plain user');
select is(public.has_role('checkin_staff', (select id from pgtap_e01_grants.ev)), false,
  'has_role(checkin_staff, event) is false for a plain user');
select is(public.has_role('delegate'), false, 'has_role(delegate) is false for a plain user');

-- Nothing changed
reset role;
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e3b1'), 0,
  'the plain user still holds no role');

-- Functions meant for the server stay out of reach (AD-27)
set local role authenticated;
select throws_ok($$ select public.outbox_status() $$, '42501', null, 'authenticated cannot call outbox_status');
select throws_ok($$ select public.custom_access_token_hook('{}'::jsonb) $$, '42501', null,
  'authenticated cannot call the access-token hook');
select throws_ok($$ select public.write_audit('x', 'x', 'x', '{}', 'x') $$, '42501', null,
  'authenticated cannot forge audit rows');
reset role;

select * from finish();
rollback;
