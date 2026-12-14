-- pgTAP: E01 roles (AD-6, AD-20, AD-27; E01-REQ-06, E01-REQ-07, E01-REQ-08).
-- user_roles structure, has_role implications, grant_role / revoke_role with
-- their audit rows, the access-token hook and its grants.
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- Fixed ids so the checks below can run under `set local role authenticated`
-- (which cannot read temp tables).
--   ...e1a1 admin        ...e1a2 second admin   ...e1e1 event_team
--   ...e1f1 finance      ...e1c1 checkin_staff  ...e1d1 delegate
--   ...e1b1 plain (no role)
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000e1a1', 'pgtap-admin@example.com'),
  ('00000000-0000-4000-8000-00000000e1a2', 'pgtap-admin2@example.com'),
  ('00000000-0000-4000-8000-00000000e1e1', 'pgtap-team@example.com'),
  ('00000000-0000-4000-8000-00000000e1f1', 'pgtap-finance@example.com'),
  ('00000000-0000-4000-8000-00000000e1c1', 'pgtap-checkin@example.com'),
  ('00000000-0000-4000-8000-00000000e1d1', 'pgtap-delegate@example.com'),
  ('00000000-0000-4000-8000-00000000e1b1', 'pgtap-plain@example.com');

insert into public.events (slug, title, starts_at, published) values
  ('pgtap-e01-event-a', 'pgTAP E01 A', now() + interval '30 days', true),
  ('pgtap-e01-event-b', 'pgTAP E01 B', now() + interval '60 days', true);

-- A schema the test roles can read (temp tables are not visible to them)
create schema pgtap_e01;
grant usage on schema pgtap_e01 to authenticated, anon;
create table pgtap_e01.ev as
  select (select id from public.events where slug = 'pgtap-e01-event-a') as a,
         (select id from public.events where slug = 'pgtap-e01-event-b') as b;
grant select on pgtap_e01.ev to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
select has_table('public', 'user_roles', 'user_roles table exists');
select columns_are('public', 'user_roles', array['id', 'user_id', 'role', 'event_id', 'granted_at', 'granted_by'],
  'user_roles has the E01 columns');
select col_is_pk('public', 'user_roles', 'id', 'user_roles.id is the primary key');
select col_type_is('public', 'user_roles', 'id', 'uuid', 'user_roles.id is a uuid');
select col_not_null('public', 'user_roles', 'user_id', 'user_roles.user_id is required');
select col_not_null('public', 'user_roles', 'role', 'user_roles.role is required');
select fk_ok('public', 'user_roles', 'user_id', 'auth', 'users', 'id');
select fk_ok('public', 'user_roles', 'event_id', 'public', 'events', 'id');
select has_index('public', 'user_roles', 'user_roles_user_idx', 'user_roles has an index on user_id');
select ok((select relrowsecurity from pg_class where oid = 'public.user_roles'::regclass), 'RLS is on for user_roles');
select has_trigger('public', 'user_roles', 'user_roles_audit_manual_edit', 'user_roles has the manual-edit trigger');
select policies_are('public', 'user_roles', array['users read own roles', 'admins read all roles'],
  'user_roles has the two read policies');

-- Constraints (as the table owner)
select throws_ok(
  $$ insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000e1b1', 'superuser') $$,
  '23514', null, 'an unknown role is refused by the check constraint');
select throws_ok(
  $$ insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000e1b1', 'checkin_staff') $$,
  '23514', null, 'checkin_staff without an event is refused');
select throws_ok(
  $$ insert into public.user_roles (user_id, role, event_id) values ('00000000-0000-4000-8000-00000000e1b1', 'finance', (select a from pgtap_e01.ev)) $$,
  '23514', null, 'an event on a non-checkin role is refused');

-- ---------------------------------------------------------------------------
-- Seed roles by hand (the first admin is granted this way: scripts/grant-first-admin.sql)
-- ---------------------------------------------------------------------------
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000e1a1', 'admin');

select results_eq(
  $$ select actor_kind, source, action, entity from public.audit_log
      where entity = 'user_roles'
        and entity_id = (select id::text from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1a1') $$,
  $$ values ('sql'::text, 'sql'::text, 'insert'::text, 'user_roles'::text) $$,
  'a manual user_roles insert is flagged source = sql (INV-11, OKR-4)'
);
select throws_ok(
  $$ insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000e1a1', 'admin') $$,
  '23505', null, 'a duplicate (user, role, null event) is refused: nulls not distinct');

-- ---------------------------------------------------------------------------
-- grant_role as admin (E01-REQ-08)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';

select isnt(public.grant_role('00000000-0000-4000-8000-00000000e1e1', 'event_team'), null, 'admin grants event_team');
select isnt(public.grant_role('00000000-0000-4000-8000-00000000e1f1', 'finance'), null, 'admin grants finance');
select isnt(public.grant_role('00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', (select a from pgtap_e01.ev)), null,
  'admin grants checkin_staff for event A');
select isnt(public.grant_role('00000000-0000-4000-8000-00000000e1d1', 'delegate'), null, 'admin grants delegate');

select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e1b1', 'superuser') $$,
  'P0001', 'INVALID_ROLE', 'grant_role refuses an unknown role');
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e1b1', 'checkin_staff') $$,
  'P0001', 'EVENT_REQUIRED', 'grant_role refuses checkin_staff without an event');
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e1b1', 'finance', (select a from pgtap_e01.ev)) $$,
  'P0001', 'EVENT_NOT_ALLOWED', 'grant_role refuses an event on a non-checkin role');
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e1b1', 'checkin_staff', -1) $$,
  'P0001', 'EVENT_NOT_FOUND', 'grant_role refuses an unknown event');
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-0000000000ff', 'finance') $$,
  'P0001', 'USER_NOT_FOUND', 'grant_role refuses an unknown user');

reset role;

select results_eq(
  $$ select actor_kind, actor_id, source, action, entity, changed_fields, job from public.audit_log
      where entity = 'user_roles' and action = 'grant_role'
        and entity_id = (select id::text from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1f1') $$,
  $$ values ('user'::text, '00000000-0000-4000-8000-00000000e1a1'::uuid, 'function'::text, 'grant_role'::text,
             'user_roles'::text, array['user_id', 'role', 'event_id']::text[], 'console'::text) $$,
  'grant_role writes one user audit row naming the admin as actor'
);
select is((select granted_by from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1f1'),
  '00000000-0000-4000-8000-00000000e1a1'::uuid, 'granted_by records the admin');
select is((select count(*)::int from public.audit_log where entity = 'user_roles' and source = 'sql'), 1,
  'grant_role writes no sql rows (only the manual insert above is flagged)');

-- Idempotent repeat
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';
select is(
  public.grant_role('00000000-0000-4000-8000-00000000e1f1', 'finance'),
  (select id from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1f1' and role = 'finance'),
  'a repeat grant returns the existing row id'
);
select is(
  public.grant_role('00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', (select a from pgtap_e01.ev)),
  (select id from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1c1' and role = 'checkin_staff'),
  'a repeat event-scoped grant returns the existing row id'
);
reset role;
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1f1'), 1,
  'a repeat grant adds no row');
select is((select count(*)::int from public.audit_log where entity = 'user_roles' and action = 'grant_role'), 4,
  'a repeat grant writes no audit row');

-- ---------------------------------------------------------------------------
-- has_role implications (E01-REQ-06, E01-REQ-07)
-- ---------------------------------------------------------------------------
create table pgtap_e01.expect (who text, sub uuid, role text, event text, expected boolean);
insert into pgtap_e01.expect values
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'admin', null, true),
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'event_team', null, true),
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'checkin_staff', 'a', true),
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'checkin_staff', 'b', true),
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'checkin_staff', null, true),
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'finance', null, false),
  ('admin', '00000000-0000-4000-8000-00000000e1a1', 'delegate', null, false),
  ('event_team', '00000000-0000-4000-8000-00000000e1e1', 'event_team', null, true),
  ('event_team', '00000000-0000-4000-8000-00000000e1e1', 'checkin_staff', 'a', true),
  ('event_team', '00000000-0000-4000-8000-00000000e1e1', 'checkin_staff', 'b', true),
  ('event_team', '00000000-0000-4000-8000-00000000e1e1', 'admin', null, false),
  ('event_team', '00000000-0000-4000-8000-00000000e1e1', 'finance', null, false),
  ('finance', '00000000-0000-4000-8000-00000000e1f1', 'finance', null, true),
  ('finance', '00000000-0000-4000-8000-00000000e1f1', 'event_team', null, false),
  ('finance', '00000000-0000-4000-8000-00000000e1f1', 'checkin_staff', 'a', false),
  ('finance', '00000000-0000-4000-8000-00000000e1f1', 'admin', null, false),
  ('checkin_staff', '00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', 'a', true),
  ('checkin_staff', '00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', null, true),
  ('checkin_staff', '00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', 'b', false),
  ('checkin_staff', '00000000-0000-4000-8000-00000000e1c1', 'event_team', null, false),
  ('delegate', '00000000-0000-4000-8000-00000000e1d1', 'delegate', null, true),
  ('delegate', '00000000-0000-4000-8000-00000000e1d1', 'checkin_staff', 'a', false),
  ('delegate', '00000000-0000-4000-8000-00000000e1d1', 'event_team', null, false),
  ('plain', '00000000-0000-4000-8000-00000000e1b1', 'delegate', null, false),
  ('plain', '00000000-0000-4000-8000-00000000e1b1', 'checkin_staff', null, false),
  ('plain', '00000000-0000-4000-8000-00000000e1b1', 'admin', null, false);
grant select on pgtap_e01.expect to authenticated;

-- Sets the caller, then asks has_role, once per row (volatile, so never cached)
create function pgtap_e01.has_role_as(p_sub uuid, p_role text, p_event_id bigint)
returns boolean language plpgsql volatile as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  return public.has_role(p_role, p_event_id);
end $f$;
grant execute on function pgtap_e01.has_role_as(uuid, text, bigint) to authenticated;

set local role authenticated;
select is(
  pgtap_e01.has_role_as(x.sub, x.role, case x.event when 'a' then ev.a when 'b' then ev.b end),
  x.expected,
  format('has_role(%s, event %s) for %s is %s', x.role, coalesce(x.event, 'null'), x.who, x.expected)
)
  from pgtap_e01.expect x, pgtap_e01.ev ev;

set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';
select throws_ok($$ select public.has_role('superuser') $$, 'P0001', 'INVALID_ROLE', 'has_role refuses an unknown role');
select throws_ok($$ select public.has_role(null) $$, 'P0001', 'INVALID_ROLE', 'has_role refuses a null role');

set local "request.jwt.claims" to '';
select is(public.has_role('admin'), false, 'has_role is false with no session (auth.uid() null)');
reset role;

-- ---------------------------------------------------------------------------
-- revoke_role (E01-REQ-08)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';
select throws_ok($$ select public.revoke_role('00000000-0000-4000-8000-00000000e1a1', 'admin') $$,
  'P0001', 'LAST_ADMIN', 'the last admin cannot be revoked');
select throws_ok($$ select public.revoke_role('00000000-0000-4000-8000-00000000e1d1', 'superuser') $$,
  'P0001', 'INVALID_ROLE', 'revoke_role refuses an unknown role');

reset role;
create table pgtap_e01.delegate_role as
  select id from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1d1' and role = 'delegate';
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';

select is(public.revoke_role('00000000-0000-4000-8000-00000000e1d1', 'delegate'), true, 'admin revokes delegate');
select is(public.revoke_role('00000000-0000-4000-8000-00000000e1d1', 'delegate'), false, 'a repeat revoke changes nothing');
select is(public.revoke_role('00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', (select b from pgtap_e01.ev)), false,
  'revoking checkin_staff for an event the user does not hold changes nothing');
reset role;

select results_eq(
  $$ select actor_kind, actor_id, source, action, changed_fields from public.audit_log
      where entity = 'user_roles' and entity_id = (select id::text from pgtap_e01.delegate_role) and action = 'revoke_role' $$,
  $$ values ('user'::text, '00000000-0000-4000-8000-00000000e1a1'::uuid, 'function'::text, 'revoke_role'::text,
             array['user_id', 'role', 'event_id']::text[]) $$,
  'revoke_role writes exactly one audit row (none for the repeat)'
);
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-4000-8000-00000000e1d1'), 0,
  'the delegate row is gone');
select is((select count(*)::int from public.audit_log where entity = 'user_roles' and source = 'sql'), 1,
  'revoke_role writes no sql rows');

-- With a second admin, an admin can be revoked
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000e1a2', 'admin');
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';
select is(public.revoke_role('00000000-0000-4000-8000-00000000e1a2', 'admin'), true, 'an admin is revoked while another admin remains');
select throws_ok($$ select public.revoke_role('00000000-0000-4000-8000-00000000e1a1', 'admin') $$,
  'P0001', 'LAST_ADMIN', 'then the remaining admin is the last one again');

-- Non-admins cannot grant or revoke (E01-REQ-12 covers every role in the grants test)
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1e1","role":"authenticated"}';
select throws_ok($$ select public.grant_role('00000000-0000-4000-8000-00000000e1e1', 'admin') $$,
  'P0001', 'FORBIDDEN', 'event_team cannot grant itself admin');
select throws_ok($$ select public.revoke_role('00000000-0000-4000-8000-00000000e1a1', 'admin') $$,
  'P0001', 'FORBIDDEN', 'event_team cannot revoke an admin');
select throws_ok($$ select public.admin_ops_status() $$, 'P0001', 'FORBIDDEN', 'event_team cannot read admin_ops_status');

set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1a1","role":"authenticated"}';
select ok(public.admin_ops_status() ? 'pending', 'admin reads admin_ops_status (outbox_status shape)');
reset role;

-- Revocation takes effect at once (the table is read on every call)
set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e1d1","role":"authenticated"}';
select is(public.has_role('delegate'), false, 'a revoked role no longer passes has_role');
reset role;

-- ---------------------------------------------------------------------------
-- custom_access_token_hook (AD-6)
-- ---------------------------------------------------------------------------
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', '00000000-0000-4000-8000-00000000e1a1',
    'claims', jsonb_build_object('sub', '00000000-0000-4000-8000-00000000e1a1', 'role', 'authenticated')
  )) -> 'claims' -> 'app_roles',
  '["admin"]'::jsonb,
  'the hook adds app_roles for an admin'
);
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', '00000000-0000-4000-8000-00000000e1b1',
    'claims', jsonb_build_object('sub', '00000000-0000-4000-8000-00000000e1b1', 'role', 'authenticated')
  )) -> 'claims' -> 'app_roles',
  '[]'::jsonb,
  'the hook adds an empty app_roles for a user with no role'
);
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', '00000000-0000-4000-8000-00000000e1b1',
    'claims', jsonb_build_object('sub', '00000000-0000-4000-8000-00000000e1b1', 'role', 'authenticated', 'aal', 'aal1')
  )) -> 'claims' ->> 'aal',
  'aal1',
  'the hook keeps the other claims'
);
insert into public.user_roles (user_id, role, event_id) values
  ('00000000-0000-4000-8000-00000000e1c1', 'checkin_staff', (select b from pgtap_e01.ev));
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', '00000000-0000-4000-8000-00000000e1c1',
    'claims', jsonb_build_object('sub', '00000000-0000-4000-8000-00000000e1c1', 'role', 'authenticated')
  )) -> 'claims' -> 'app_roles',
  '["checkin_staff"]'::jsonb,
  'app_roles lists each role name once (two events, one name)'
);

select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'supabase_auth_admin can execute the hook');
select ok(not has_function_privilege(r, 'public.custom_access_token_hook(jsonb)', 'execute'), format('%s cannot execute the hook', r))
  from unnest(array['anon', 'authenticated', 'service_role']) as r;

-- ---------------------------------------------------------------------------
-- Function settings (AD-27 conventions)
-- ---------------------------------------------------------------------------
create temp table t_fns (sig regprocedure, mutates boolean);
insert into t_fns values
  ('public.has_role(text, bigint)', false),
  ('public.grant_role(uuid, text, bigint)', true),
  ('public.revoke_role(uuid, text, bigint)', true),
  ('public.admin_ops_status()', false),
  ('public.custom_access_token_hook(jsonb)', false);

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig)) from t_fns;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig))
  from t_fns;
select ok((select 'app.via_fn=on' = any(proconfig) from pg_proc where oid = sig), format('%s marks portal-function context', sig))
  from t_fns where mutates;
select ok(not has_function_privilege('anon', sig, 'execute'), format('anon cannot execute %s', sig)) from t_fns;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_fns) and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the E01 functions'
);

select * from finish();
rollback;
