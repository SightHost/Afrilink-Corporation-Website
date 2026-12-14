-- pgTAP: the F0 email outbox and job heartbeats (AD-14, AD-27, AD-28;
-- F0-REQ-08, F0-REQ-09, F0-REQ-10, F0-REQ-11, F0-REQ-12, F0-REQ-26).
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.
--
-- now() is fixed for the whole transaction, so "time passing" is simulated by
-- moving next_attempt_at / claimed_at / created_at back by hand. Concurrent
-- claims (skip locked across two sessions) cannot run in one session; the
-- test covers the single-session half: a leased row is not claimed again.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Tables, RLS and grants
-- ---------------------------------------------------------------------------
select has_table('public', 'email_outbox', 'email_outbox table exists');
select columns_are('public', 'email_outbox', array[
  'id', 'template', 'recipient', 'data', 'order_id', 'status', 'attempts', 'next_attempt_at',
  'claimed_at', 'sent_at', 'provider_id', 'last_error', 'created_at'
], 'email_outbox has the planned columns');
select col_type_is('public', 'email_outbox', 'id', 'uuid', 'email_outbox.id is a uuid (the Resend Idempotency-Key)');
select col_default_is('public', 'email_outbox', 'status', 'pending'::text, 'email_outbox.status defaults to pending');
select col_default_is('public', 'email_outbox', 'attempts', 0, 'email_outbox.attempts defaults to 0');
select fk_ok('public', 'email_outbox', 'order_id', 'public', 'orders', 'id');
select has_index('public', 'email_outbox', 'email_outbox_status_due_idx', 'email_outbox (status, next_attempt_at) index exists');

select has_table('public', 'job_heartbeats', 'job_heartbeats table exists');
select columns_are('public', 'job_heartbeats', array['job', 'last_beat_at', 'details'], 'job_heartbeats has its columns');
select col_is_pk('public', 'job_heartbeats', 'job', 'job_heartbeats.job is the primary key');

select ok((select relrowsecurity from pg_class where oid = t::regclass), format('RLS is on for %s', t))
  from unnest(array['public.email_outbox', 'public.job_heartbeats']) as t;
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('email_outbox', 'job_heartbeats')), 0,
  'email_outbox and job_heartbeats have no policies');
select ok(has_table_privilege('service_role', t, 'select'), format('service_role can read %s', t))
  from unnest(array['public.email_outbox', 'public.job_heartbeats']) as t;
select ok(not has_table_privilege('service_role', t, p), format('service_role holds no %s on %s', p, t))
  from unnest(array['public.email_outbox', 'public.job_heartbeats']) as t,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;
select ok(not has_table_privilege(r, t, p), format('%s holds no %s on %s', r, p, t))
  from unnest(array['public.email_outbox', 'public.job_heartbeats']) as t,
       unnest(array['anon', 'authenticated']) as r,
       unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p;

-- ---------------------------------------------------------------------------
-- Functions: security definer, empty search_path, service_role only (AD-27)
-- ---------------------------------------------------------------------------
create temp table t_fns (sig regprocedure);
insert into t_fns values
  ('public.complete_order(uuid, text)'),
  ('public.claim_outbox(integer)'),
  ('public.mark_outbox_sent(uuid, text)'),
  ('public.mark_outbox_failed(uuid, text, boolean)'),
  ('public.record_heartbeat(text, jsonb)'),
  ('public.outbox_status(interval)');

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig)) from t_fns;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig))
  from t_fns;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_fns, unnest(array['anon', 'authenticated']) as r;
select ok(has_function_privilege('service_role', sig, 'execute'), format('service_role can execute %s', sig)) from t_fns;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_fns) and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the outbox functions'
);

set local role authenticated;
select throws_ok($$ select * from public.claim_outbox(1) $$, '42501', null, 'authenticated cannot claim outbox rows');
reset role;
set local role anon;
select throws_ok($$ select public.outbox_status() $$, '42501', null, 'anon cannot read outbox status');
reset role;

-- ---------------------------------------------------------------------------
-- Purchase: create_order -> complete_order enqueues exactly one email
-- (F0-REQ-08, F0-REQ-11) and audits every row it changes (F0-REQ-12)
-- ---------------------------------------------------------------------------
-- Start from an empty outbox so counts below are exact (rolled back at the end)
delete from public.email_outbox;

insert into public.events (slug, title, starts_at, venue, city, published)
values ('pgtap-outbox-event', 'pgTAP outbox event', now() + interval '30 days', 'Hall A', 'Johannesburg', true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP Outbox General', 35000, 10 from public.events where slug = 'pgtap-outbox-event';

create temp table t_order as
select * from public.create_order(
  (select id from public.ticket_types where name = 'pgTAP Outbox General'), 2, 'Outbox Buyer', 'Outbox@Example.com'
);
create temp table t_tickets as
select * from public.complete_order((select id from t_order), 'pf-outbox-1');

select is((select count(*)::int from t_tickets), 2, 'complete_order still returns the issued tickets');
select is((select count(*)::int from public.email_outbox where order_id = (select id from t_order)), 1,
  'complete_order enqueues exactly one email');
select results_eq(
  $$ select template, recipient, status, attempts from public.email_outbox where order_id = (select id from t_order) $$,
  $$ values ('ticket-confirmation'::text, 'outbox@example.com'::text, 'pending'::text, 0) $$,
  'the row is a pending ticket-confirmation to the buyer email'
);
select ok((select next_attempt_at <= now() from public.email_outbox where order_id = (select id from t_order)),
  'the new row is due at once');
select is(
  (select data from public.email_outbox where order_id = (select id from t_order)),
  jsonb_build_object(
    'order', jsonb_build_object('id', (select id from t_order), 'buyer_name', 'Outbox Buyer', 'quantity', 2, 'amount_cents', 70000),
    'event', jsonb_build_object('title', 'pgTAP outbox event',
                                'starts_at', (select starts_at from public.events where slug = 'pgtap-outbox-event'),
                                'venue', 'Hall A', 'city', 'Johannesburg'),
    'ticket_type', jsonb_build_object('name', 'pgTAP Outbox General'),
    'tickets', (select jsonb_agg(jsonb_build_object('id', id)) from t_tickets)
  ),
  'the data snapshot holds what the template needs'
);

select is(
  (select count(*)::int from public.audit_log
    where action = 'complete_order' and source = 'function' and job = 'payfast-itn' and actor_kind = 'system'
      and ((entity = 'orders' and entity_id = (select id::text from t_order))
        or (entity = 'ticket_types' and entity_id = (select id::text from public.ticket_types where name = 'pgTAP Outbox General'))
        or (entity = 'tickets' and entity_id in (select id::text from t_tickets))
        or (entity = 'email_outbox' and entity_id in (select id::text from public.email_outbox where order_id = (select id from t_order))))),
  5, 'complete_order audits the order, the ticket type, each ticket and the outbox row'
);
select is(
  (select count(*)::int from public.audit_log
    where source = 'sql'
      and (entity_id = (select id::text from t_order) or entity_id in (select id::text from t_tickets))),
  0, 'a purchase writes zero sql rows'
);

-- Repeat notice: nothing new
select is((select count(*)::int from public.complete_order((select id from t_order), 'pf-outbox-1')), 0,
  'a repeated complete_order returns no tickets');
select is((select count(*)::int from public.email_outbox where order_id = (select id from t_order)), 1,
  'a repeated complete_order enqueues nothing');
select is(
  (select count(*)::int from public.audit_log where action = 'complete_order' and entity_id = (select id::text from t_order)),
  1, 'a repeated complete_order writes no audit row'
);

-- ---------------------------------------------------------------------------
-- claim_outbox (F0-REQ-09)
-- ---------------------------------------------------------------------------
select throws_ok($$ select * from public.claim_outbox(0) $$, 'P0001', 'INVALID_BATCH', 'claim_outbox rejects a batch of 0');

create temp table t_claim1 as select * from public.claim_outbox(10);
select is((select count(*)::int from t_claim1), 1, 'claim_outbox claims the due row');
select results_eq(
  $$ select status, attempts, claimed_at = now() from public.email_outbox where order_id = (select id from t_order) $$,
  $$ values ('sending'::text, 1, true) $$,
  'a claimed row is sending, attempts 1, claimed now'
);
select is(
  (select count(*)::int from public.audit_log where action = 'claim_outbox' and entity_id = (select id::text from t_claim1)),
  1, 'claim_outbox audits each claimed row'
);
select is((select count(*)::int from public.claim_outbox(10)), 0, 'a leased row is not claimed again');

-- Oldest first, batch size respected
insert into public.email_outbox (template, recipient, data, created_at)
values ('ticket-confirmation', 'a@example.com', '{}', now() - interval '3 minutes'),
       ('ticket-confirmation', 'b@example.com', '{}', now() - interval '2 minutes'),
       ('ticket-confirmation', 'c@example.com', '{}', now() - interval '1 minute');
select results_eq(
  $$ select recipient from public.claim_outbox(2) order by created_at $$,
  $$ values ('a@example.com'::text), ('b@example.com'::text) $$,
  'claim_outbox takes the oldest due rows up to the batch size'
);
select results_eq(
  $$ select recipient from public.claim_outbox(5) $$,
  $$ values ('c@example.com'::text) $$,
  'the next claim takes the remaining row'
);
-- Rows not yet due are skipped
insert into public.email_outbox (template, recipient, data, next_attempt_at)
values ('ticket-confirmation', 'later@example.com', '{}', now() + interval '5 minutes');
select is((select count(*)::int from public.claim_outbox(5)), 0, 'a row not yet due is not claimed');

-- ---------------------------------------------------------------------------
-- mark_outbox_failed: backoff, then success on the 4th attempt (F0-REQ-09)
-- ---------------------------------------------------------------------------
create temp table t_row as select id from t_claim1;

select is(public.mark_outbox_failed((select id from t_row), 'HTTP 500 internal_server_error', false), 'pending',
  'a retryable failure returns the row to pending');
select results_eq(
  $$ select status, attempts, next_attempt_at = now() + interval '1 minute', last_error
       from public.email_outbox where id = (select id from t_row) $$,
  $$ values ('pending'::text, 1, true, 'HTTP 500 internal_server_error'::text) $$,
  'attempt 1 backs off 1 minute and records only status and error name'
);
select is((select count(*)::int from public.claim_outbox(10)), 0, 'a backed-off row is not claimed before it is due');

-- Attempt 2 (made due by hand: "time passes")
update public.email_outbox set next_attempt_at = now() where id = (select id from t_row);
select is((select count(*)::int from public.claim_outbox(10)), 1, 'the row is claimed again once due');
select is(public.mark_outbox_failed((select id from t_row), 'HTTP 500 internal_server_error', false), 'pending', 'attempt 2 fails');
select ok((select next_attempt_at = now() + interval '2 minutes' from public.email_outbox where id = (select id from t_row)),
  'attempt 2 backs off 2 minutes');

-- Attempt 3
update public.email_outbox set next_attempt_at = now() where id = (select id from t_row);
select is((select count(*)::int from public.claim_outbox(10)), 1, 'claimed for attempt 3');
select is(public.mark_outbox_failed((select id from t_row), 'HTTP 500 internal_server_error', false), 'pending', 'attempt 3 fails');
select ok((select next_attempt_at = now() + interval '4 minutes' from public.email_outbox where id = (select id from t_row)),
  'attempt 3 backs off 4 minutes');

-- Attempt 4 succeeds
update public.email_outbox set next_attempt_at = now() where id = (select id from t_row);
select is((select count(*)::int from public.claim_outbox(10)), 1, 'claimed for attempt 4');
select is(public.mark_outbox_sent((select id from t_row), 'resend-id-1'), true, 'mark_outbox_sent marks the leased row');
select results_eq(
  $$ select status, attempts, provider_id, last_error, sent_at = now()
       from public.email_outbox where id = (select id from t_row) $$,
  $$ values ('sent'::text, 4, 'resend-id-1'::text, null::text, true) $$,
  'the row is sent after 4 attempts, error cleared'
);
select is(public.mark_outbox_sent((select id from t_row), 'resend-id-2'), false, 'a sent row cannot be marked again');
select is(public.mark_outbox_failed((select id from t_row), 'HTTP 500 x', false), null, 'a sent row cannot be failed');
select is(
  (select count(*)::int from public.audit_log where entity = 'email_outbox' and entity_id = (select id::text from t_row)
      and action in ('mark_outbox_failed', 'mark_outbox_sent')),
  4, 'each mark writes one audit row (3 failures, 1 send)'
);

-- Backoff caps at 60 minutes
insert into public.email_outbox (template, recipient, data, attempts) values ('ticket-confirmation', 'cap@example.com', '{}', 6);
create temp table t_cap as select id from public.claim_outbox(10);
select is(public.mark_outbox_failed((select id from t_cap), 'HTTP 503 x', false), 'pending', 'attempt 7 fails and retries');
select ok((select next_attempt_at = now() + interval '60 minutes' from public.email_outbox where id = (select id from t_cap)),
  'attempt 7 backs off 60 minutes (64 capped)');

-- ---------------------------------------------------------------------------
-- Attempts exhausted, permanent reject
-- ---------------------------------------------------------------------------
update public.email_outbox set next_attempt_at = now() where id = (select id from t_cap);
select is((select count(*)::int from public.claim_outbox(10)), 1, 'claimed for attempt 8');
select is((select attempts from public.email_outbox where id = (select id from t_cap)), 8, 'attempts is 8');
select is(public.mark_outbox_failed((select id from t_cap), 'HTTP 500 internal_server_error', false), 'failed',
  'the 8th failure marks the row failed');
update public.email_outbox set next_attempt_at = now() - interval '1 hour' where id = (select id from t_cap);
select is((select count(*)::int from public.claim_outbox(10)), 0, 'a failed row is never claimed a 9th time');

insert into public.email_outbox (template, recipient, data) values ('ticket-confirmation', 'reject@example.com', '{}');
create temp table t_reject as select id from public.claim_outbox(10);
select is(public.mark_outbox_failed((select id from t_reject), 'HTTP 422 validation_error', true), 'failed',
  'a permanent reject fails at once');
select is((select attempts from public.email_outbox where id = (select id from t_reject)), 1, 'after one attempt');

-- ---------------------------------------------------------------------------
-- Lease reclaim (crash mid-drain)
-- ---------------------------------------------------------------------------
insert into public.email_outbox (template, recipient, data) values ('ticket-confirmation', 'crash@example.com', '{}');
create temp table t_crash as select id from public.claim_outbox(10);
-- The drain "crashed" after Resend accepted: the row stays sending.
update public.email_outbox set claimed_at = now() - interval '4 minutes' where id = (select id from t_crash);
select is((select count(*)::int from public.claim_outbox(10)), 0, 'a lease younger than 5 minutes is respected');
update public.email_outbox set claimed_at = now() - interval '6 minutes' where id = (select id from t_crash);
select results_eq(
  $$ select id, attempts from public.claim_outbox(10) $$,
  $$ select id, 2 from t_crash $$,
  'an expired lease is claimed again (same id, so the same Idempotency-Key)'
);

-- An expired lease after the 8th attempt is failed, not re-sent
insert into public.email_outbox (template, recipient, data, status, attempts, claimed_at)
values ('ticket-confirmation', 'gaveup@example.com', '{}', 'sending', 8, now() - interval '6 minutes');
select is((select count(*)::int from public.claim_outbox(10) where recipient = 'gaveup@example.com'), 0,
  'an expired lease on the 8th attempt is not claimed');
select results_eq(
  $$ select status, last_error from public.email_outbox where recipient = 'gaveup@example.com' $$,
  $$ values ('failed'::text, 'LEASE_EXPIRED'::text) $$,
  'it is marked failed with LEASE_EXPIRED'
);

-- ---------------------------------------------------------------------------
-- Heartbeat and outbox_status (F0-REQ-10, F0-REQ-26, F0-REQ-27)
-- ---------------------------------------------------------------------------
delete from public.job_heartbeats where job = 'outbox-drain';
select is((public.outbox_status() ->> 'last_beat_at'), null, 'no heartbeat yet');

select lives_ok($$ select public.record_heartbeat('outbox-drain', '{"claimed":0}') $$, 'record_heartbeat writes a beat');
select lives_ok($$ select public.record_heartbeat('outbox-drain', '{"claimed":1}') $$, 'record_heartbeat updates the beat');
select results_eq(
  $$ select count(*)::int, max(last_beat_at) = now(), max(details ->> 'claimed') from public.job_heartbeats where job = 'outbox-drain' $$,
  $$ values (1, true, '1'::text) $$,
  'one heartbeat row per job, updated in place'
);
select ok((public.outbox_status() ->> 'last_beat_at')::timestamptz = now(), 'outbox_status reports the last beat');

delete from public.email_outbox;
insert into public.email_outbox (template, recipient, data, status, created_at) values
  ('ticket-confirmation', 'p1@example.com', '{}', 'pending', now() - interval '16 minutes'),
  ('ticket-confirmation', 'p2@example.com', '{}', 'sending', now() - interval '20 minutes'),
  ('ticket-confirmation', 'p3@example.com', '{}', 'pending', now() - interval '1 minute'),
  ('ticket-confirmation', 's1@example.com', '{}', 'sent', now() - interval '2 hours'),
  ('ticket-confirmation', 'f1@example.com', '{}', 'failed', now() - interval '2 hours');
select is((public.outbox_status() ->> 'pending')::int, 3, 'pending counts pending and sending rows');
select is((public.outbox_status() ->> 'stale_pending')::int, 2, 'stale_pending counts rows created over 15 minutes ago');
select is((public.outbox_status() ->> 'oldest_pending_at')::timestamptz, now() - interval '20 minutes',
  'oldest_pending_at is the oldest pending or sending row');
select is((public.outbox_status() ->> 'failed')::int, 1, 'failed counts failed rows');
select is((public.outbox_status(interval '30 minutes') ->> 'stale_pending')::int, 0, 'the stale threshold is a parameter');
select ok(public.outbox_status()::text !~ '@', 'outbox_status returns no email addresses');

select * from finish();
rollback;
