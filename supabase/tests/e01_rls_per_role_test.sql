-- pgTAP: pre-ship gate 4, RLS per role (INV-7, AD-2, AD-8; E01-REQ-11).
-- One user per role plus a plain signed-in user and anon. Each selects every
-- business table; the row counts must match the RLS matrix in the E01 story:
--
-- | table                         | anon | plain/delegate | checkin_staff | finance | event_team | admin |
-- | user_roles                    | 0    | own            | own           | own     | own        | all   |
-- | orders, tickets               | 0    | 0              | 0             | all     | all        | all   |
-- | audit_log                     | 0    | 0              | 0             | 0       | 0          | all   |
-- | delegates                     | 0    | 0              | 0             | 0       | all        | all   |
-- | portal_actions                | 0    | 0              | 0             | 0       | all        | all   |
-- | email_outbox, job_heartbeats  | no select grant for anon or authenticated                   |
-- | events                        | published, for every role                                   |
--
-- A linked delegate (E01 story 2) sees their own delegate row, only the
-- tickets can_see_ticket allows (named on, or bought), and no portal_actions.
--
-- Also: anon and authenticated hold no write grant on any business table.
-- Run with `npx supabase test db` against the local stack (Docker).

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Fixtures: one user per role (fixed ids), an event, an order and a ticket
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000e2a1', 'rls-admin@example.com'),
  ('00000000-0000-4000-8000-00000000e2e1', 'rls-team@example.com'),
  ('00000000-0000-4000-8000-00000000e2f1', 'rls-finance@example.com'),
  ('00000000-0000-4000-8000-00000000e2c1', 'rls-checkin@example.com'),
  ('00000000-0000-4000-8000-00000000e2d1', 'rls-delegate@example.com'),
  ('00000000-0000-4000-8000-00000000e2b1', 'rls-plain@example.com');

insert into public.events (slug, title, starts_at, published) values
  ('pgtap-rls-published', 'pgTAP RLS published', now() + interval '30 days', true),
  ('pgtap-rls-draft', 'pgTAP RLS draft', now() + interval '30 days', false);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP RLS General', 10000, 50 from public.events where slug = 'pgtap-rls-published';

-- Roles by hand (each insert is itself flagged in audit_log, so admin sees rows there)
insert into public.user_roles (user_id, role, event_id) values
  ('00000000-0000-4000-8000-00000000e2a1', 'admin', null),
  ('00000000-0000-4000-8000-00000000e2e1', 'event_team', null),
  ('00000000-0000-4000-8000-00000000e2f1', 'finance', null),
  ('00000000-0000-4000-8000-00000000e2c1', 'checkin_staff', (select id from public.events where slug = 'pgtap-rls-published')),
  ('00000000-0000-4000-8000-00000000e2d1', 'delegate', null);

do $$ begin
  perform public.create_order(
    (select id from public.ticket_types where name = 'pgTAP RLS General'), 1, 'RLS Buyer', 'rls-buyer@example.com');
end $$;
insert into public.tickets (order_id)
select id from public.orders where buyer_email = 'rls-buyer@example.com';

-- A linked delegate: the delegate row first, then a confirmed account with
-- the same email (the link trigger links them). One more ticket on the
-- buyer's order is named to them; a portal action exists for the totals.
insert into public.delegates (email, first_name, last_name) values
  ('rls-linked@example.com', 'Linked', 'Delegate'),
  ('rls-other@example.com', 'Other', 'Person');
insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-4000-8000-00000000e271', 'rls-linked@example.com', now());
insert into public.tickets (order_id, delegate_id)
select o.id, d.id from public.orders o, public.delegates d
 where o.buyer_email = 'rls-buyer@example.com' and d.email = 'rls-linked@example.com';
insert into public.portal_actions (user_id, delegate_id, action)
select '00000000-0000-4000-8000-00000000e271', id, 'tickets_listed' from public.delegates where email = 'rls-linked@example.com';

-- Totals as the owner, readable by the test roles
create schema pgtap_e01_rls;
grant usage on schema pgtap_e01_rls to anon, authenticated;
create table pgtap_e01_rls.totals as
  select (select count(*)::int from public.user_roles) as user_roles,
         (select count(*)::int from public.orders) as orders,
         (select count(*)::int from public.tickets) as tickets,
         (select count(*)::int from public.audit_log) as audit_log,
         (select count(*)::int from public.events where published) as published_events,
         (select count(*)::int from public.delegates) as delegates,
         (select count(*)::int from public.portal_actions) as portal_actions;
grant select on pgtap_e01_rls.totals to anon, authenticated;

select cmp_ok((select orders from pgtap_e01_rls.totals), '>=', 1, 'fixture: at least one order');
select cmp_ok((select tickets from pgtap_e01_rls.totals), '>=', 1, 'fixture: at least one ticket');
select cmp_ok((select audit_log from pgtap_e01_rls.totals), '>=', 1, 'fixture: at least one audit row');
select cmp_ok((select user_roles from pgtap_e01_rls.totals), '>=', 5, 'fixture: the five role rows');
select cmp_ok((select delegates from pgtap_e01_rls.totals), '>=', 2, 'fixture: at least two delegates');
select cmp_ok((select portal_actions from pgtap_e01_rls.totals), '>=', 1, 'fixture: at least one portal action');
select is((select user_id from public.delegates where email = 'rls-linked@example.com'),
  '00000000-0000-4000-8000-00000000e271'::uuid, 'fixture: the confirmed account is linked to its delegate');

-- Expected rows per role: 'own' is the user's own role rows, 'all' the total
create table pgtap_e01_rls.matrix (who text, sub uuid, user_roles text, orders text, audit_log text, people text);
insert into pgtap_e01_rls.matrix values
  ('plain',         '00000000-0000-4000-8000-00000000e2b1', 'own', '0',   '0',   '0'),
  ('delegate',      '00000000-0000-4000-8000-00000000e2d1', 'own', '0',   '0',   '0'),
  ('checkin_staff', '00000000-0000-4000-8000-00000000e2c1', 'own', '0',   '0',   '0'),
  ('finance',       '00000000-0000-4000-8000-00000000e2f1', 'own', 'all', '0',   '0'),
  ('event_team',    '00000000-0000-4000-8000-00000000e2e1', 'own', 'all', '0',   'all'),
  ('admin',         '00000000-0000-4000-8000-00000000e2a1', 'all', 'all', 'all', 'all');
grant select on pgtap_e01_rls.matrix to authenticated;

create table pgtap_e01_rls.own (sub uuid, n int);
insert into pgtap_e01_rls.own
  select m.sub, (select count(*)::int from public.user_roles r where r.user_id = m.sub) from pgtap_e01_rls.matrix m;
grant select on pgtap_e01_rls.own to authenticated;

-- Row count of one table as one user. Not security definer: it runs as the
-- calling role, so RLS applies. Volatile, so the claims are set per call.
create function pgtap_e01_rls.count_as(p_sub uuid, p_table text)
returns int language plpgsql volatile as $f$
declare n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute format('select count(*)::int from public.%I', p_table) into n;
  return n;
end $f$;
grant execute on function pgtap_e01_rls.count_as(uuid, text) to authenticated;

-- Rows anon can see; a missing select grant counts as none
create function pgtap_e01_rls.anon_visible(p_table text)
returns int language plpgsql volatile as $f$
declare n int;
begin
  execute format('select count(*)::int from public.%I', p_table) into n;
  return n;
exception when insufficient_privilege then
  return 0;
end $f$;
grant execute on function pgtap_e01_rls.anon_visible(text) to anon;

-- ---------------------------------------------------------------------------
-- Signed-in roles
-- ---------------------------------------------------------------------------
set local role authenticated;

select is(
  pgtap_e01_rls.count_as(m.sub, 'user_roles'),
  case m.user_roles when 'all' then t.user_roles else o.n end,
  format('%s sees %s user_roles rows', m.who, m.user_roles)
) from pgtap_e01_rls.matrix m join pgtap_e01_rls.own o using (sub), pgtap_e01_rls.totals t;

select is(
  pgtap_e01_rls.count_as(m.sub, 'orders'),
  case m.orders when 'all' then t.orders else 0 end,
  format('%s sees %s orders', m.who, m.orders)
) from pgtap_e01_rls.matrix m, pgtap_e01_rls.totals t;

select is(
  pgtap_e01_rls.count_as(m.sub, 'tickets'),
  case m.orders when 'all' then t.tickets else 0 end,
  format('%s sees %s tickets', m.who, m.orders)
) from pgtap_e01_rls.matrix m, pgtap_e01_rls.totals t;

select is(
  pgtap_e01_rls.count_as(m.sub, 'audit_log'),
  case m.audit_log when 'all' then t.audit_log else 0 end,
  format('%s sees %s audit_log rows', m.who, m.audit_log)
) from pgtap_e01_rls.matrix m, pgtap_e01_rls.totals t;

select is(
  pgtap_e01_rls.count_as(m.sub, 'delegates'),
  case m.people when 'all' then t.delegates else 0 end,
  format('%s sees %s delegates', m.who, m.people)
) from pgtap_e01_rls.matrix m, pgtap_e01_rls.totals t;

select is(
  pgtap_e01_rls.count_as(m.sub, 'portal_actions'),
  case m.people when 'all' then t.portal_actions else 0 end,
  format('%s sees %s portal_actions', m.who, m.people)
) from pgtap_e01_rls.matrix m, pgtap_e01_rls.totals t;

-- The linked delegate: own delegate row, only the ticket named to them
-- (not the buyer's other ticket), no orders, no portal_actions
select is(pgtap_e01_rls.count_as('00000000-0000-4000-8000-00000000e271', 'delegates'), 1,
  'a linked delegate sees exactly one delegates row');
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e271","role":"authenticated"}';
select is((select email from public.delegates), 'rls-linked@example.com', 'and it is their own');
select is((select count(*)::int from public.tickets), 1, 'a linked delegate sees only the ticket named to them');
select is((select d.email from public.tickets t join public.delegates d on d.id = t.delegate_id), 'rls-linked@example.com',
  'the visible ticket is the one named to them');
select is((select count(*)::int from public.orders), 0, 'a linked delegate sees no orders');
select is((select count(*)::int from public.portal_actions), 0, 'a linked delegate cannot read portal_actions');
select is((select count(*)::int from public.user_roles), 0, 'a linked delegate with no roles sees no user_roles rows');

select is(
  pgtap_e01_rls.count_as(m.sub, 'events'),
  t.published_events,
  format('%s sees only published events', m.who)
) from pgtap_e01_rls.matrix m, pgtap_e01_rls.totals t;

-- The plain user sees exactly none of the role rows of others
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e2b1","role":"authenticated"}';
select is((select count(*)::int from public.user_roles), 0, 'a plain user sees no user_roles rows');
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e2d1","role":"authenticated"}';
select is((select count(*)::int from public.user_roles where user_id <> '00000000-0000-4000-8000-00000000e2d1'), 0,
  'a delegate sees no one else''s user_roles rows');

-- Outbox and heartbeats: no select at all
select throws_ok($$ select count(*) from public.email_outbox $$, '42501', null, 'authenticated cannot read email_outbox');
select throws_ok($$ select count(*) from public.job_heartbeats $$, '42501', null, 'authenticated cannot read job_heartbeats');

-- Writes are refused even for admin (functions only, AD-8)
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e2a1","role":"authenticated"}';
select throws_ok($$ insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000e2b1', 'admin') $$,
  '42501', null, 'an admin cannot insert into user_roles directly');
select throws_ok($$ update public.orders set status = 'paid' $$, '42501', null, 'an admin cannot update orders directly');
select throws_ok($$ delete from public.tickets $$, '42501', null, 'an admin cannot delete tickets directly');
select throws_ok($$ update public.delegates set email = 'x@example.com' $$, '42501', null, 'an admin cannot update delegates directly');
select throws_ok($$ insert into public.portal_actions (delegate_id, action) select id, 'tickets_listed' from public.delegates $$,
  '42501', null, 'an admin cannot insert portal_actions directly');
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-00000000e271","role":"authenticated"}';
select throws_ok($$ update public.delegates set email = 'changed@example.com' $$, '42501', null,
  'a linked delegate cannot change their own email (or any field) directly');
reset role;

-- ---------------------------------------------------------------------------
-- anon
-- ---------------------------------------------------------------------------
set local role anon;
set local "request.jwt.claims" to '{"role":"anon"}';
select throws_ok($$ select count(*) from public.user_roles $$, '42501', null, 'anon cannot read user_roles');
select is(pgtap_e01_rls.anon_visible('orders'), 0, 'anon sees no orders');
select is(pgtap_e01_rls.anon_visible('tickets'), 0, 'anon sees no tickets');
select throws_ok($$ select count(*) from public.audit_log $$, '42501', null, 'anon cannot read audit_log');
select throws_ok($$ select count(*) from public.email_outbox $$, '42501', null, 'anon cannot read email_outbox');
select throws_ok($$ select count(*) from public.delegates $$, '42501', null, 'anon cannot read delegates');
select throws_ok($$ select count(*) from public.portal_actions $$, '42501', null, 'anon cannot read portal_actions');
select is((select count(*)::int from public.events), (select published_events from pgtap_e01_rls.totals),
  'anon sees only published events');
reset role;

-- ---------------------------------------------------------------------------
-- No write grants for anon or authenticated (AD-8)
-- ---------------------------------------------------------------------------
select ok(not has_table_privilege(r, format('public.%I', t), p), format('%s holds no %s on %s', r, p, t))
  from unnest(array['anon', 'authenticated']) as r,
       unnest(array['events', 'ticket_types', 'orders', 'tickets', 'event_media', 'user_roles',
                    'email_outbox', 'job_heartbeats', 'audit_log', 'delegates', 'portal_actions']) as t,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;

select ok(has_table_privilege('authenticated', format('public.%I', t), 'select'), format('authenticated may select %s (under RLS)', t))
  from unnest(array['user_roles', 'orders', 'tickets', 'audit_log', 'delegates', 'portal_actions']) as t;
select ok(not has_table_privilege('anon', format('public.%I', t), 'select'), format('anon cannot select %s', t))
  from unnest(array['user_roles', 'audit_log', 'email_outbox', 'job_heartbeats', 'delegates', 'portal_actions']) as t;

-- Every staff policy is for authenticated only, so anon never calls has_role
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('user_roles', 'orders', 'tickets', 'audit_log', 'delegates', 'portal_actions')
      and roles <> array['authenticated']::name[]),
  0, 'the E01 policies apply to authenticated only'
);
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'public' and tablename in ('user_roles', 'orders', 'tickets', 'audit_log', 'delegates', 'portal_actions') and cmd <> 'SELECT'),
  0, 'the E01 policies are select-only'
);

select * from finish();
rollback;
