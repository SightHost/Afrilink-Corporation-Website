-- pgTAP: the F0 audit log (INV-11, AD-20, AD-27; F0-REQ-12, F0-REQ-13).
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Table, columns, RLS and grants
-- ---------------------------------------------------------------------------
select has_table('public', 'audit_log', 'audit_log table exists');
select columns_are('public', 'audit_log', array[
  'id', 'occurred_at', 'actor_kind', 'actor_id', 'job', 'source', 'action', 'entity', 'entity_id',
  'changed_fields', 'db_role'
], 'audit_log has the AD-20 columns and no value columns');
select col_type_is('public', 'audit_log', 'changed_fields', 'text[]', 'changed_fields holds field names');
select col_type_is('public', 'audit_log', 'actor_id', 'uuid', 'actor_id is a uuid');
select col_is_null('public', 'audit_log', 'actor_id', 'actor_id is nullable (system and sql rows)');
select ok((select relrowsecurity from pg_class where oid = 'public.audit_log'::regclass), 'RLS is on for audit_log');
select policies_are('public', 'audit_log', array['admins read audit log'],
  'audit_log has only the E01 admin read policy');

select ok(has_table_privilege('service_role', 'public.audit_log', 'select'), 'service_role can read audit_log');
select ok(not has_table_privilege(r, 'public.audit_log', p), format('%s holds no %s on audit_log', r, p))
  from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;
select ok(not has_table_privilege('anon', 'public.audit_log', 'select'), 'anon cannot read audit_log');
-- E01 grants authenticated select under the "admins read audit log" policy
-- (has_role('admin')); supabase/tests/e01_rls_per_role_test.sql checks the rows.
select ok(has_table_privilege('authenticated', 'public.audit_log', 'select'), 'authenticated reads audit_log only through RLS');

select has_trigger('public', 'audit_log', 'audit_log_no_update_delete', 'append-only row trigger exists');
select has_trigger('public', 'audit_log', 'audit_log_no_truncate', 'append-only truncate trigger exists');
select has_trigger('public', 'orders', 'orders_audit_manual_edit', 'orders has the manual-edit trigger');
select has_trigger('public', 'tickets', 'tickets_audit_manual_edit', 'tickets has the manual-edit trigger');

-- ---------------------------------------------------------------------------
-- Functions: security definer, empty search_path, service_role only (AD-27)
-- ---------------------------------------------------------------------------
create temp table t_callable (sig regprocedure);
-- E02 dropped create_order; create_checkout_order (20261216000000_e02_orders.sql)
-- is the audited guest-checkout entry point now
insert into t_callable values
  ('public.create_checkout_order(jsonb, uuid)'),
  ('public.fail_order(uuid)'),
  ('public.expire_unpaid_orders()');

create temp table t_internal (sig regprocedure);
insert into t_internal values
  ('public.write_audit(text, text, text, text[], text)'),
  ('public.audit_session_role()'),
  ('public.audit_manual_edit()'),
  ('public.audit_log_append_only()');

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig))
  from (select sig from t_callable union all select sig from t_internal) s;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig))
  from (select sig from t_callable union all select sig from t_internal) s;
select ok((select 'app.via_fn=on' = any(proconfig) from pg_proc where oid = sig), format('%s marks portal-function context', sig))
  from t_callable;

select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_callable, unnest(array['anon', 'authenticated']) as r;
select ok(has_function_privilege('service_role', sig, 'execute'), format('service_role can execute %s', sig))
  from t_callable;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute internal %s', r, sig))
  from t_internal, unnest(array['anon', 'authenticated', 'service_role']) as r;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_callable union all select sig from t_internal)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the audit functions'
);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.events (slug, title, starts_at, published)
values ('pgtap-audit-event', 'pgTAP audit event', now() + interval '30 days', true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select id, 'pgTAP Audit General', 10000, 50 from public.events where slug = 'pgtap-audit-event';

-- One seat of the audit ticket type, held (E02: create_checkout_order replaces create_order)
create schema pgtap_f0_audit;
create function pgtap_f0_audit.hold() returns uuid
language sql volatile as $f$
  select (public.create_checkout_order(jsonb_build_array(jsonb_build_object(
            'ticket_type_id', (select id from public.ticket_types where name = 'pgTAP Audit General'),
            'quantity', 1))) ->> 'order_id')::uuid
$f$;

-- ---------------------------------------------------------------------------
-- create_checkout_order: one function row per row it writes, no sql row
-- (F0-REQ-12). E02 moved the buyer fields to submit_checkout_details, so the
-- "no personal values" check now runs on that function's row.
-- ---------------------------------------------------------------------------
create temp table t_order as select pgtap_f0_audit.hold() as id;

select results_eq(
  $$ select actor_kind, actor_id, job, source, action, entity
       from public.audit_log where entity_id = (select id::text from t_order) $$,
  $$ values ('system'::text, null::uuid, 'guest-checkout'::text, 'function'::text, 'create_checkout_order'::text, 'orders'::text) $$,
  'create_checkout_order writes one system audit row for the new order'
);
select ok(
  (select 'hold_expires_at' = any(changed_fields) from public.audit_log where entity_id = (select id::text from t_order)),
  'the create_checkout_order row names the fields it set'
);
select is(
  (select count(*)::int from public.audit_log
    where action = 'create_checkout_order' and job = 'guest-checkout'
      and (entity_id = (select id::text from t_order)
        or entity_id in (select l.id::text from public.order_lines l where l.order_id = (select id from t_order))
        or entity_id in (select h.id::text from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
                          where l.order_id = (select id from t_order)))),
  3, 'create_checkout_order audits the order, its line and its seat hold'
);

select lives_ok(
  $$ select public.submit_checkout_details(
       (select id from t_order),
       '{"first_name": "Audit", "last_name": "Buyer", "email": "audit@example.com", "phone": "0820000000"}'::jsonb,
       jsonb_build_array(jsonb_build_object(
         'ticket_type_id', (select id from public.ticket_types where name = 'pgTAP Audit General'),
         'first_name', 'Audit', 'last_name', 'Buyer', 'email', 'audit@example.com')),
       '{"given": true, "wording_version": "pgtap-v1"}'::jsonb) $$,
  'submit_checkout_details fills the buyer fields'
);
select results_eq(
  $$ select actor_kind, job, source, changed_fields from public.audit_log
      where entity_id = (select id::text from t_order) and action = 'submit_checkout_details' $$,
  $$ values ('system'::text, 'guest-checkout'::text, 'function'::text,
             array['buyer_name', 'buyer_email', 'buyer_phone', 'buyer_delegate_id', 'billing_address', 'buyer_vat_number']::text[]) $$,
  'submit_checkout_details writes one order row naming the buyer fields'
);
select is(
  (select count(*)::int from public.audit_log
    where (entity_id = (select id::text from t_order)
           or entity in ('delegates', 'consents', 'order_delegates'))
      and array_to_string(changed_fields, ',') ~ '@|Audit Buyer|0820000000'),
  0, 'audit rows hold field names, never personal values (AD-20)'
);
select isnt((select db_role from public.audit_log where entity_id = (select id::text from t_order) and action = 'create_checkout_order'), null,
  'the row records the database role');

-- ---------------------------------------------------------------------------
-- fail_order (F0-REQ-12)
-- ---------------------------------------------------------------------------
select is(public.fail_order((select id from t_order)), true, 'fail_order fails a pending order');
select is((select status from public.orders where id = (select id from t_order)), 'failed', 'the order is failed');
select results_eq(
  $$ select actor_kind, job, source, changed_fields
       from public.audit_log where entity_id = (select id::text from t_order) and action = 'fail_order' $$,
  $$ values ('system'::text, 'payfast-itn'::text, 'function'::text, array['status']::text[]) $$,
  'fail_order writes one audit row naming status'
);
-- E02: fail_order also releases the order's holds, one audit row each
select is(
  (select count(*)::int from public.audit_log a
     join public.seat_holds h on a.entity = 'seat_holds' and a.entity_id = h.id::text
     join public.order_lines l on l.id = h.order_line_id
    where l.order_id = (select id from t_order) and a.action = 'fail_order' and a.job = 'payfast-itn'),
  1, 'fail_order audits the released seat hold'
);
select is(public.fail_order((select id from t_order)), false, 'fail_order on a non-pending order changes nothing');
select is(
  (select count(*)::int from public.audit_log where entity_id = (select id::text from t_order) and action = 'fail_order'),
  1, 'a no-op fail_order writes no audit row'
);
select is(
  (select count(*)::int from public.audit_log where entity_id = (select id::text from t_order) and source = 'sql'),
  0, 'portal functions write no sql rows'
);

-- A signed-in caller is recorded as a user with auth.uid()
create temp table t_user_order as select pgtap_f0_audit.hold() as id;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-0000000000aa","role":"authenticated"}';
select is(public.fail_order((select id from t_user_order)), true, 'fail_order runs with a user session');
select results_eq(
  $$ select actor_kind, actor_id from public.audit_log
      where entity_id = (select id::text from t_user_order) and action = 'fail_order' $$,
  $$ values ('user'::text, '00000000-0000-4000-8000-0000000000aa'::uuid) $$,
  'a signed-in caller is recorded as user + auth.uid()'
);
set local "request.jwt.claims" to '';

-- ---------------------------------------------------------------------------
-- expire_unpaid_orders (F0-REQ-12)
-- ---------------------------------------------------------------------------
create temp table t_old_order as select pgtap_f0_audit.hold() as id;
-- Lapse the hold by hand: this manual edit is itself flagged (checked below).
-- E02 expires on hold_expires_at (was created_at + 30 minutes).
update public.orders set hold_expires_at = now() - interval '1 minute' where id = (select id from t_old_order);

select cmp_ok(public.expire_unpaid_orders(), '>=', 1, 'expire_unpaid_orders expires at least the old order');
select is((select status from public.orders where id = (select id from t_old_order)), 'expired', 'the old order is expired');
select results_eq(
  $$ select actor_kind, job, source, changed_fields from public.audit_log
      where entity_id = (select id::text from t_old_order) and action = 'expire_unpaid_orders' $$,
  $$ values ('system'::text, 'expire-unpaid-orders'::text, 'function'::text, array['status']::text[]) $$,
  'expire_unpaid_orders writes one audit row per expired order'
);
select results_eq(
  $$ select action, changed_fields from public.audit_log
      where entity_id = (select id::text from t_old_order) and source = 'sql' $$,
  $$ values ('update'::text, array['hold_expires_at']::text[]) $$,
  'the manual hold_expires_at edit was flagged as a sql row'
);

-- ---------------------------------------------------------------------------
-- Manual edits outside functions (F0-REQ-13)
-- ---------------------------------------------------------------------------
create temp table t_manual as select pgtap_f0_audit.hold() as id;
update public.orders set buyer_phone = '0829999999' where id = (select id from t_manual);

select results_eq(
  $$ select actor_kind, source, action, entity, changed_fields, job from public.audit_log
      where entity_id = (select id::text from t_manual) and source = 'sql' $$,
  $$ values ('sql'::text, 'sql'::text, 'update'::text, 'orders'::text, array['buyer_phone']::text[], null::text) $$,
  'update orders set buyer_phone outside a function writes a sql row naming buyer_phone'
);
select is(
  (select count(*)::int from public.audit_log
    where entity_id = (select id::text from t_manual) and array_to_string(changed_fields, ',') like '%0829999999%'),
  0, 'the sql row holds no new value'
);

-- E02 tickets carry their own type and amounts (not null)
insert into public.tickets (order_id, ticket_type_id, gross_cents, vat_cents)
select id, (select id from public.ticket_types where name = 'pgTAP Audit General'), 10000, 1304 from t_manual;
select results_eq(
  $$ select action, entity from public.audit_log
      where source = 'sql' and entity = 'tickets'
        and entity_id in (select id::text from public.tickets where order_id = (select id from t_manual)) $$,
  $$ values ('insert'::text, 'tickets'::text) $$,
  'a manual ticket insert is flagged'
);

delete from public.tickets where order_id = (select id from t_manual);
select is(
  (select count(*)::int from public.audit_log where source = 'sql' and entity = 'tickets' and action = 'delete'),
  1, 'a manual ticket delete is flagged'
);

-- A function call earlier in the transaction does not hide a later manual edit
do $$ begin perform public.fail_order((select id from t_manual)); end $$;
update public.orders set buyer_name = 'Changed' where id = (select id from t_manual);
select is(
  (select count(*)::int from public.audit_log
    where entity_id = (select id::text from t_manual) and source = 'sql' and changed_fields = array['buyer_name']),
  1, 'app.via_fn is restored after a function returns, so the later edit is flagged'
);

-- ---------------------------------------------------------------------------
-- Append-only (INV-11)
-- ---------------------------------------------------------------------------
select throws_ok($$ update public.audit_log set action = 'x' $$, 'P0001', 'AUDIT_LOG_APPEND_ONLY',
  'update audit_log raises AUDIT_LOG_APPEND_ONLY, even for the owner');
select throws_ok($$ delete from public.audit_log $$, 'P0001', 'AUDIT_LOG_APPEND_ONLY',
  'delete from audit_log raises AUDIT_LOG_APPEND_ONLY');
select throws_ok($$ truncate public.audit_log $$, 'P0001', 'AUDIT_LOG_APPEND_ONLY',
  'truncate audit_log raises AUDIT_LOG_APPEND_ONLY');

set local role service_role;
select throws_ok($$ update public.audit_log set action = 'x' $$, '42501', null,
  'service_role cannot update audit_log');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'service_role cannot delete from audit_log');
select throws_ok($$ insert into public.audit_log (actor_kind, source, action, entity, entity_id, db_role)
                    values ('system', 'function', 'x', 'x', 'x', 'x') $$, '42501', null,
  'service_role cannot insert into audit_log directly');
select throws_ok($$ select public.write_audit('x', 'x', 'x', '{}', 'x') $$, '42501', null,
  'service_role cannot call write_audit to forge a function row');
reset role;

set local role authenticated;
select throws_ok($$ select public.fail_order(gen_random_uuid()) $$, '42501', null,
  'authenticated cannot call fail_order');
reset role;

-- ---------------------------------------------------------------------------
-- Order expiry runs through the audited function
-- ---------------------------------------------------------------------------
select results_eq(
  $$ select schedule::text, command::text from cron.job where jobname = 'expire-unpaid-orders' $$,
  $$ values ('*/10 * * * *', 'select public.expire_unpaid_orders()') $$,
  'expire-unpaid-orders runs the audited function every 10 minutes'
);

select * from finish();
rollback;
