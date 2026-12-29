-- pgTAP: E02 payments (INV-2, INV-7, INV-11, INV-17; AD-9, AD-10, AD-13,
-- AD-14, AD-20, AD-27; E02-REQ-19..26, 29; OKR-1, OKR-8).
-- Checks 20261216010000_e02_payments.sql (and the parts of
-- 20261216000000_e02_orders.sql the payment path uses): payment_notices and
-- payments; apply_payment (paid order, released holds, one ticket per named
-- seat with its gross and VAT, one delegate-ticket email each, audit rows,
-- idempotency, errors, an expired order still paid); notices; finance alerts;
-- fail_order releasing holds; legacy-data invariants and my_tickets on the
-- migrated schema; the OKR views.
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Tables, views and columns
-- ---------------------------------------------------------------------------
select has_table('public', 'payment_notices', 'payment_notices table exists');
select has_table('public', 'payments', 'payments table exists');
select columns_are('public', 'payment_notices', array[
  'id', 'provider', 'received_at', 'source_ip', 'raw_body', 'order_id', 'pf_payment_id', 'payment_status',
  'checks', 'outcome', 'processed_at', 'payment_id'
], 'payment_notices has its columns');
select columns_are('public', 'payments', array[
  'id', 'order_id', 'method', 'source_ref', 'amount_cents', 'fee_cents', 'notice_id', 'result', 'confirmed_at'
], 'payments has its columns');
select has_column('public', 'email_outbox', 'dedupe_key', 'email_outbox.dedupe_key exists');
select col_is_unique('public', 'email_outbox', 'dedupe_key', 'email_outbox.dedupe_key is unique');
select col_is_unique('public', 'payments', array['method', 'source_ref'], 'one payment per (method, source_ref) (AD-9)');
select col_default_is('public', 'payments', 'fee_cents', 0, 'payments.fee_cents defaults to 0');
select fk_ok('public', 'payments', 'order_id', 'public', 'orders', 'id');
select fk_ok('public', 'payments', 'notice_id', 'public', 'payment_notices', 'id');
select fk_ok('public', 'payment_notices', 'order_id', 'public', 'orders', 'id');
select fk_ok('public', 'payment_notices', 'payment_id', 'public', 'payments', 'id');
select has_index('public', 'payments', 'payments_order_idx', 'payments order index exists');
select has_index('public', 'payment_notices', 'payment_notices_order_idx', 'payment_notices order index exists');
select has_index('public', 'payment_notices', 'payment_notices_pf_idx', 'payment_notices PayFast id index exists');
select has_trigger('public', 'payments', 'payments_audit_manual_edit', 'payments has the manual-edit trigger');

select has_view('public', 'checkout_completion_by_event', 'checkout_completion_by_event view exists');
select has_view('public', 'payfast_fee_share', 'payfast_fee_share view exists');
select columns_are('public', 'checkout_completion_by_event', array['event_id', 'started', 'paid', 'completion'],
  'checkout_completion_by_event has its columns');
select columns_are('public', 'payfast_fee_share', array['fee_cents', 'amount_cents', 'share'], 'payfast_fee_share has its columns');
select ok((select coalesce('security_invoker=true' = any(reloptions), false) from pg_class where oid = format('public.%I', v)::regclass),
  format('%s is security_invoker', v))
  from unnest(array['checkout_completion_by_event', 'payfast_fee_share', 'ticket_availability']) as v;

-- ---------------------------------------------------------------------------
-- RLS, policies and grants (AD-8)
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = format('public.%I', t)::regclass), format('RLS is on for %s', t))
  from unnest(array['payment_notices', 'payments']) as t;
select policies_are('public', 'payments', array['finance and event team read payments'], 'payments has its one read policy');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'payment_notices'), 0,
  'payment_notices has no policies (raw bodies are server-only)');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'payments'
             and (roles <> array['authenticated']::name[] or cmd <> 'SELECT')), 0,
  'the payments policy is select-only, for authenticated only');

select ok(not has_table_privilege(r, format('public.%I', t), p), format('%s holds no %s on %s', r, p, t))
  from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['payment_notices', 'payments']) as t,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;
select ok(has_table_privilege('authenticated', 'public.payments', 'select'), 'authenticated may select payments (under RLS)');
select ok(not has_table_privilege('authenticated', 'public.payment_notices', 'select'), 'authenticated cannot select payment_notices');
select ok(not has_table_privilege('anon', format('public.%I', t), 'select'), format('anon cannot select %s', t))
  from unnest(array['payment_notices', 'payments']) as t;
select ok(has_table_privilege('service_role', format('public.%I', t), 'select'), format('service_role can read %s', t))
  from unnest(array['payment_notices', 'payments', 'checkout_completion_by_event', 'payfast_fee_share', 'ticket_availability']) as t;
select ok(not has_table_privilege(r, format('public.%I', v), 'select'), format('%s cannot select %s', r, v))
  from unnest(array['anon', 'authenticated']) as r,
       unnest(array['checkout_completion_by_event', 'payfast_fee_share', 'ticket_availability']) as v;

-- ---------------------------------------------------------------------------
-- Functions (AD-27): service_role only
-- ---------------------------------------------------------------------------
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname = 'complete_order'),
  'complete_order is dropped (apply_payment replaces it, AD-9)');

create temp table t_callable (sig regprocedure);
insert into t_callable values
  ('public.record_payment_notice(text, text)'),
  ('public.record_notice_result(uuid, uuid, text, text, jsonb, text, uuid)'),
  ('public.raise_finance_alert(text, text, uuid, jsonb)'),
  ('public.apply_payment(uuid, text, text, integer, integer, uuid)');

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig)) from t_callable;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig))
  from t_callable;
select ok((select 'app.via_fn=on' = any(proconfig) from pg_proc where oid = sig), format('%s marks portal-function context', sig))
  from t_callable;
select ok(has_function_privilege('service_role', sig, 'execute'), format('service_role can execute %s', sig)) from t_callable;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_callable, unnest(array['anon', 'authenticated']) as r;
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid in (select sig from t_callable) and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the E02 payment functions'
);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.events (slug, title, starts_at, venue, city, published) values
  ('pgtap-e02p-a', 'pgTAP E02P A', now() + interval '30 days', 'Hall P', 'Durban', true),
  ('pgtap-e02p-b', 'pgTAP E02P B', now() + interval '31 days', 'Hall Q', 'Durban', true),
  ('pgtap-e02p-okr1', 'pgTAP E02P OKR1', now() + interval '32 days', null, null, true),
  ('pgtap-e02p-okr2', 'pgTAP E02P OKR2', now() + interval '33 days', null, null, true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select e.id, v.name, v.price, 10
  from public.events e
  join (values ('pgtap-e02p-a', 'pgTAP E02P A', 350000),
               ('pgtap-e02p-b', 'pgTAP E02P B', 10000),
               ('pgtap-e02p-okr1', 'pgTAP E02P OKR1', 10000),
               ('pgtap-e02p-okr2', 'pgTAP E02P OKR2', 10000)) as v(slug, name, price) on v.slug = e.slug;

-- Ids in a schema the test roles can read (temp tables are not visible to them)
create schema pgtap_e02p;
grant usage on schema pgtap_e02p to authenticated;
create table pgtap_e02p.ids (k text primary key, v uuid);
grant select on pgtap_e02p.ids to authenticated;
create function pgtap_e02p.id(p_k text) returns uuid
language sql stable as $f$ select v from pgtap_e02p.ids where k = p_k $f$;
grant execute on function pgtap_e02p.id(text) to authenticated;

create function pgtap_e02p.tt(p_name text) returns bigint
language sql stable as $f$ select id from public.ticket_types where name = p_name $f$;
-- Hold p_qty seats of one type; returns the order id
create function pgtap_e02p.hold(p_name text, p_qty int) returns uuid
language sql volatile as $f$
  select (public.create_checkout_order(jsonb_build_array(jsonb_build_object(
            'ticket_type_id', pgtap_e02p.tt(p_name), 'quantity', p_qty))) ->> 'order_id')::uuid
$f$;
-- Buyer "Pay Buyer"; seat n named "Seat <n>" with the n-th email
create function pgtap_e02p.details(p_order uuid, p_name text, p_email text, p_seats text[]) returns void
language plpgsql volatile as $f$
begin
  perform public.submit_checkout_details(
    p_order,
    -- A billing address, so orders above R5,000 pass (E02-REQ-40; checked in e02_documents_test.sql)
    jsonb_build_object('first_name', 'Pay', 'last_name', 'Buyer', 'email', p_email,
      'billing_address', jsonb_build_object('line1', '1 Pay Street', 'city', 'Durban', 'postal_code', '4001')),
    (select jsonb_agg(jsonb_build_object('ticket_type_id', pgtap_e02p.tt(p_name),
                                         'first_name', 'Seat', 'last_name', s.n::text, 'email', s.email) order by s.n)
       from unnest(p_seats) with ordinality as s(email, n)),
    '{"given": true, "wording_version": "pgtap-v1"}'::jsonb);
end $f$;

-- ---------------------------------------------------------------------------
-- apply_payment: a valid PayFast payment (AD-9, AD-13, AD-14; E02-REQ-19..23)
-- ---------------------------------------------------------------------------
insert into pgtap_e02p.ids select 'o1', pgtap_e02p.hold('pgTAP E02P A', 2);
select lives_ok(
  $$ select pgtap_e02p.details(pgtap_e02p.id('o1'), 'pgTAP E02P A', 'pay.buyer@example.com',
                               array['pay.one@example.com', 'pay.two@example.com']) $$,
  'fixture: two seats named');
create temp table t_o1_holds as
select h.id from public.seat_holds h join public.order_lines l on l.id = h.order_line_id where l.order_id = pgtap_e02p.id('o1');

create temp table t_pay1 as
select public.apply_payment(pgtap_e02p.id('o1'), 'payfast', 'pf-e02-1', 700000, 1610) as r;

select results_eq(
  $$ select status, paid_at = now(), pf_payment_id from public.orders where id = pgtap_e02p.id('o1') $$,
  $$ values ('paid'::text, true, 'pf-e02-1'::text) $$,
  'the order is paid now, with the PayFast id'
);
select is((select count(*)::int from public.seat_holds where id in (select id from t_o1_holds) and released_at is null), 0,
  'its holds are released');
select results_eq(
  $$ select d.email, t.ticket_type_id, t.gross_cents, t.vat_cents, t.order_line_id
       from public.tickets t join public.delegates d on d.id = t.delegate_id
      where t.order_id = pgtap_e02p.id('o1') order by d.email $$,
  $$ select v.email, pgtap_e02p.tt('pgTAP E02P A'), 350000, 45652,
            (select l.id from public.order_lines l where l.order_id = pgtap_e02p.id('o1'))
       from (values ('pay.one@example.com'::text), ('pay.two@example.com'::text)) v(email) order by v.email $$,
  'one ticket per named delegate, with its type, line, gross 350000 and VAT round(350000 x 1500 / 11500)'
);
select is((select count(*)::int from public.tickets where order_id = pgtap_e02p.id('o1')), 2, 'exactly two tickets');
select results_eq(
  $$ select order_id, method, source_ref, amount_cents, fee_cents, notice_id, result
       from public.payments where order_id = pgtap_e02p.id('o1') $$,
  $$ select pgtap_e02p.id('o1'), 'payfast'::text, 'pf-e02-1'::text, 700000, 1610, null::uuid, (select r from t_pay1) $$,
  'one payment row with the amount, the fee and the stored result'
);
select results_eq(
  $$ select o.template, o.recipient, (o.data -> 'ticket' ->> 'id')::uuid
       from public.email_outbox o where o.order_id = pgtap_e02p.id('o1') order by o.recipient $$,
  $$ select 'delegate-ticket'::text, d.email, t.id
       from public.tickets t join public.delegates d on d.id = t.delegate_id
      where t.order_id = pgtap_e02p.id('o1') order by d.email $$,
  'one delegate-ticket email per delegate, each carrying that delegate''s ticket id'
);
select results_eq(
  $$ select entity, count(*)::int from public.audit_log
      where action = 'apply_payment' and job = 'payfast-itn' and source = 'function' and actor_kind = 'system'
        and (entity_id = pgtap_e02p.id('o1')::text
          or entity_id in (select id::text from t_o1_holds)
          or entity_id in (select id::text from public.tickets where order_id = pgtap_e02p.id('o1'))
          or entity_id in (select id::text from public.email_outbox where order_id = pgtap_e02p.id('o1'))
          or entity_id = (select r ->> 'payment_id' from t_pay1))
      group by entity order by entity $$,
  $$ values ('email_outbox'::text, 2), ('orders'::text, 1), ('payments'::text, 1), ('seat_holds'::text, 1), ('tickets'::text, 2) $$,
  'apply_payment audits the order, the hold, each ticket, each email and the payment (job payfast-itn)'
);
select is((select changed_fields from public.audit_log where action = 'apply_payment' and entity = 'orders'
             and entity_id = pgtap_e02p.id('o1')::text),
  array['status', 'paid_at', 'pf_payment_id']::text[], 'the order row names status, paid_at and pf_payment_id');
select is(
  (select count(*)::int from public.audit_log
    where source = 'sql'
      and (entity_id = pgtap_e02p.id('o1')::text
        or entity_id in (select id::text from public.tickets where order_id = pgtap_e02p.id('o1'))
        or entity_id = (select r ->> 'payment_id' from t_pay1))),
  0, 'a payment writes no sql rows'
);

select ok((select r ?& array['order_id', 'payment_id', 'status', 'ticket_ids', 'invoice_id'] from t_pay1),
  'the result has order_id, payment_id, status, ticket_ids and invoice_id');
select is((select (r ->> 'order_id')::uuid from t_pay1), pgtap_e02p.id('o1'), 'the result names the order');
select is((select (r ->> 'payment_id')::uuid from t_pay1), (select id from public.payments where order_id = pgtap_e02p.id('o1')),
  'the result names the payment');
select is((select r ->> 'status' from t_pay1), 'paid', 'the result status is paid');
select is((select (r ->> 'invoice_id')::uuid from t_pay1),
  (select id from public.documents where order_id = pgtap_e02p.id('o1') and kind = 'tax_invoice'),
  'invoice_id names the tax invoice issued with the payment (E02-REQ-35)');
select set_eq(
  $$ select (jsonb_array_elements_text(r -> 'ticket_ids'))::uuid from t_pay1 $$,
  $$ select id from public.tickets where order_id = pgtap_e02p.id('o1') $$,
  'ticket_ids are the two issued tickets'
);

-- Idempotent on (method, source_ref): four repeats change nothing (AD-9, AD-10)
create temp table t_audit_before as select count(*)::int as n from public.audit_log;
select is(public.apply_payment(pgtap_e02p.id('o1'), 'payfast', 'pf-e02-1', 700000, 1610), (select r from t_pay1),
  format('repeat %s returns the identical result', n))
  from generate_series(1, 4) as n;
select is((select count(*)::int from public.payments where order_id = pgtap_e02p.id('o1')), 1, 'still one payment');
select is((select count(*)::int from public.tickets where order_id = pgtap_e02p.id('o1')), 2, 'still two tickets');
select is((select count(*)::int from public.email_outbox where order_id = pgtap_e02p.id('o1')), 2, 'still two emails');
select is((select count(*)::int from public.audit_log), (select n from t_audit_before), 'the repeats write no audit row');

-- ---------------------------------------------------------------------------
-- apply_payment errors
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.apply_payment(gen_random_uuid(), 'payfast', 'pf-e02-nf', 100, 0) $$,
  'P0001', 'ORDER_NOT_FOUND', 'an unknown order → ORDER_NOT_FOUND');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o1'), 'payfast', 'pf-e02-other', 700000, 0) $$,
  'P0001', 'ORDER_NOT_PAYABLE', 'a paid order paid again under another reference → ORDER_NOT_PAYABLE');

insert into pgtap_e02p.ids select 'o2', pgtap_e02p.hold('pgTAP E02P B', 1);
select lives_ok($$ select pgtap_e02p.details(pgtap_e02p.id('o2'), 'pgTAP E02P B', 'eft.buyer@example.com', array['eft.seat@example.com']) $$,
  'fixture: an order with buyer details');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'payfast', 'pf-e02-2', 9999, 0) $$,
  'P0001', 'AMOUNT_MISMATCH', 'an amount other than the order''s → AMOUNT_MISMATCH');

insert into pgtap_e02p.ids select 'o3', pgtap_e02p.hold('pgTAP E02P B', 1);
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o3'), 'payfast', 'pf-e02-3', 10000, 0) $$,
  'P0001', 'ORDER_NOT_PAYABLE', 'a pending order without buyer details → ORDER_NOT_PAYABLE');
select is((select count(*)::int from public.payments where order_id = pgtap_e02p.id('o3')), 0, 'and no payment is recorded');

select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'card', 'x-1', 10000, 0) $$,
  'P0001', 'INVALID_PAYMENT', 'an unknown method → INVALID_PAYMENT');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), null, 'x-1', 10000, 0) $$,
  'P0001', 'INVALID_PAYMENT', 'no method → INVALID_PAYMENT');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'payfast', '   ', 10000, 0) $$,
  'P0001', 'INVALID_PAYMENT', 'a blank source reference → INVALID_PAYMENT');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'payfast', 'x-1', -1, 0) $$,
  'P0001', 'INVALID_PAYMENT', 'a negative amount → INVALID_PAYMENT');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'payfast', 'x-1', null, 0) $$,
  'P0001', 'INVALID_PAYMENT', 'no amount → INVALID_PAYMENT');
select throws_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'payfast', 'x-1', 10000, -5) $$,
  'P0001', 'INVALID_PAYMENT', 'a negative fee → INVALID_PAYMENT');

-- EFT goes through the same path (job eft, no PayFast id)
select lives_ok($$ select public.apply_payment(pgtap_e02p.id('o2'), 'eft', 'EFT-REF-1', 10000, 0) $$, 'an EFT payment is applied');
select results_eq(
  $$ select status, pf_payment_id from public.orders where id = pgtap_e02p.id('o2') $$,
  $$ values ('paid'::text, null::text) $$,
  'the EFT order is paid with no PayFast id'
);
select results_eq(
  $$ select job, changed_fields from public.audit_log
      where action = 'apply_payment' and entity = 'orders' and entity_id = pgtap_e02p.id('o2')::text $$,
  $$ values ('eft'::text, array['status', 'paid_at']::text[]) $$,
  'the EFT order row is audited with job eft'
);

-- ---------------------------------------------------------------------------
-- Notices (AD-10): stored before any check, results recorded on the row
-- ---------------------------------------------------------------------------
create temp table t_n1 as select public.record_payment_notice('m_payment_id=x&amount_gross=100.00', ' 197.97.145.144 ') as id;
select results_eq(
  $$ select provider, raw_body, source_ip, received_at = now(), order_id, checks, outcome, processed_at, payment_id
       from public.payment_notices where id = (select id from t_n1) $$,
  $$ values ('payfast'::text, 'm_payment_id=x&amount_gross=100.00'::text, '197.97.145.144'::text, true,
             null::uuid, null::jsonb, null::text, null::timestamptz, null::uuid) $$,
  'record_payment_notice stores the raw body, the trimmed source IP and the time, nothing checked yet'
);
create temp table t_n2 as select public.record_payment_notice(null, '  ') as id;
select results_eq(
  $$ select raw_body, source_ip from public.payment_notices where id = (select id from t_n2) $$,
  $$ values (''::text, null::text) $$,
  'an empty notice is still stored (blank body, no IP)'
);
select lives_ok($$ select public.record_payment_notice('m_payment_id=x&amount_gross=100.00', '197.97.145.144') $$,
  'a retried notice is stored again');
select is((select count(*)::int from public.payment_notices where raw_body = 'm_payment_id=x&amount_gross=100.00'), 2,
  'no unique key: both copies are kept');

-- An expired order still gets paid (story 4 adds on_hold); this one names
-- notice n1 and pays a fee
insert into pgtap_e02p.ids select 'o4', pgtap_e02p.hold('pgTAP E02P B', 1);
select lives_ok($$ select pgtap_e02p.details(pgtap_e02p.id('o4'), 'pgTAP E02P B', 'late.buyer@example.com', array['late.seat@example.com']) $$,
  'fixture: details for the late order');
update public.seat_holds set expires_at = now() - interval '1 minute'
 where order_line_id in (select id from public.order_lines where order_id = pgtap_e02p.id('o4'));
update public.orders set hold_expires_at = now() - interval '1 minute' where id = pgtap_e02p.id('o4');
select cmp_ok(public.expire_unpaid_orders(), '>=', 1, 'the late order expires');
select is((select status from public.orders where id = pgtap_e02p.id('o4')), 'expired', 'it is expired');
create temp table t_pay4 as
select public.apply_payment(pgtap_e02p.id('o4'), 'payfast', 'pf-e02-4', 10000, 230, (select id from t_n1)) as r;
select is((select status from public.orders where id = pgtap_e02p.id('o4')), 'paid', 'an expired order is still paid');
select is((select count(*)::int from public.tickets where order_id = pgtap_e02p.id('o4')), 1, 'and its ticket is issued');
select is((select notice_id from public.payments where order_id = pgtap_e02p.id('o4')), (select id from t_n1),
  'the payment names its notice');

select lives_ok(
  $$ select public.record_notice_result((select id from t_n1), pgtap_e02p.id('o4'), ' pf-e02-4 ', 'COMPLETE',
       '{"signature": "pass", "merchant": "pass", "sourceIp": "pass", "amount": "pass", "validate": "pass"}'::jsonb,
       'applied', (select (r ->> 'payment_id')::uuid from t_pay4)) $$,
  'record_notice_result records the checks and the outcome');
select results_eq(
  $$ select order_id, pf_payment_id, payment_status, checks ->> 'signature', outcome, processed_at = now(), payment_id
       from public.payment_notices where id = (select id from t_n1) $$,
  $$ select pgtap_e02p.id('o4'), 'pf-e02-4'::text, 'COMPLETE'::text, 'pass'::text, 'applied'::text, true,
            (select (r ->> 'payment_id')::uuid from t_pay4) $$,
  'the notice row holds the order, the trimmed PayFast id, the status, the checks and the outcome'
);
select throws_ok(
  $$ select public.record_notice_result((select id from t_n2), null, null, null, '{}'::jsonb, 'bogus') $$,
  '23514', null, 'an unknown outcome is refused');
select throws_ok(
  $$ select public.record_notice_result(gen_random_uuid(), null, null, null, '{}'::jsonb, 'rejected') $$,
  'P0001', 'NOTICE_NOT_FOUND', 'an unknown notice → NOTICE_NOT_FOUND');
select is((select count(*)::int from public.audit_log where entity = 'payment_notices'), 0,
  'notices write no audit rows (the row is its own record)');

-- ---------------------------------------------------------------------------
-- raise_finance_alert: one email per (kind, ref)
-- ---------------------------------------------------------------------------
select is(public.raise_finance_alert('amount_mismatch', 'pf-e02-x', pgtap_e02p.id('o1'),
                                     jsonb_build_object('notice_id', (select id from t_n2))), true,
  'the first alert is queued');
select is(public.raise_finance_alert('amount_mismatch', 'pf-e02-x', pgtap_e02p.id('o1'),
                                     jsonb_build_object('notice_id', (select id from t_n2))), false,
  'a repeat of the same kind and ref is not');
select results_eq(
  $$ select template, recipient, order_id, data ->> 'kind', (data ->> 'notice_id')::uuid, status
       from public.email_outbox where dedupe_key = 'amount_mismatch:pf-e02-x' $$,
  $$ select 'finance-alert'::text, (select value #>> '{}' from public.settings where key = 'finance_alert_email'),
            pgtap_e02p.id('o1'), 'amount_mismatch'::text, (select id from t_n2), 'pending'::text $$,
  'one finance-alert row to the finance_alert_email setting, keyed kind:ref'
);
select results_eq(
  $$ select job, source, changed_fields from public.audit_log
      where action = 'raise_finance_alert'
        and entity_id = (select id::text from public.email_outbox where dedupe_key = 'amount_mismatch:pf-e02-x') $$,
  $$ values ('payfast-itn'::text, 'function'::text,
             array['template', 'recipient', 'data', 'order_id', 'dedupe_key', 'status']::text[]) $$,
  'the alert is audited once'
);
select is(public.raise_finance_alert('amount_mismatch', 'pf-e02-y', null, null), true, 'another ref is another alert');

-- ---------------------------------------------------------------------------
-- fail_order releases the holds (PayFast CANCELLED / FAILED)
-- ---------------------------------------------------------------------------
insert into pgtap_e02p.ids select 'o5', pgtap_e02p.hold('pgTAP E02P B', 1);
create temp table t_avail_b as select public.available_seats(pgtap_e02p.tt('pgTAP E02P B')) as n;
select is(public.fail_order(pgtap_e02p.id('o5')), true, 'fail_order fails the pending order');
select is((select status from public.orders where id = pgtap_e02p.id('o5')), 'failed', 'the order is failed');
select is(
  (select count(*)::int from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
    where l.order_id = pgtap_e02p.id('o5') and h.released_at = now()),
  1, 'its hold is released');
select is(public.available_seats(pgtap_e02p.tt('pgTAP E02P B')), (select n + 1 from t_avail_b), 'the seat is available again');
select is(public.fail_order(pgtap_e02p.id('o5')), false, 'a second fail_order changes nothing');

-- ---------------------------------------------------------------------------
-- Legacy data (E02-REQ-29). The backfill cannot be replayed here, so its
-- invariants are checked on the migrated schema.
-- ---------------------------------------------------------------------------
select col_not_null('public', 'tickets', c, format('every ticket has %s (backfilled, then not null)', c))
  from unnest(array['ticket_type_id', 'gross_cents', 'vat_cents']::name[]) as c;
select is((select count(*)::int from public.orders o
            where o.ticket_type_id is not null
              and not exists (select 1 from public.order_lines l where l.order_id = o.id)), 0,
  'every order with a ticket type has its order line');
select is((select count(*)::int from public.tickets t join public.order_lines l on l.id = t.order_line_id
            where t.ticket_type_id <> l.ticket_type_id or l.order_id <> t.order_id), 0,
  'a ticket''s type and order match its order line');
select is((select count(*)::int from public.seat_holds h join public.order_lines l on l.id = h.order_line_id
            join public.orders o on o.id = l.order_id
            where h.released_at is null and o.status <> 'pending'), 0,
  'only pending orders hold live seats');

-- my_tickets reads the type from the ticket itself: a signed-in buyer sees a
-- new ticket (named to a guest) and a pre-E02 one (no delegate, no line)
insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-4000-8000-0000000e02f1', 'mt.buyer@example.com', now());
insert into pgtap_e02p.ids select 'o6', pgtap_e02p.hold('pgTAP E02P A', 1);
select lives_ok($$ select pgtap_e02p.details(pgtap_e02p.id('o6'), 'pgTAP E02P A', 'mt.buyer@example.com', array['mt.guest@example.com']) $$,
  'fixture: a signed-in buyer names a guest');
select lives_ok($$ select public.apply_payment(pgtap_e02p.id('o6'), 'payfast', 'pf-e02-6', 350000, 0) $$, 'fixture: paid');
insert into pgtap_e02p.ids select 't_new', id from public.tickets where order_id = pgtap_e02p.id('o6');
insert into public.tickets (order_id, ticket_type_id, gross_cents, vat_cents)
values (pgtap_e02p.id('o6'), pgtap_e02p.tt('pgTAP E02P A'), 350000, 45652);
insert into pgtap_e02p.ids select 't_legacy', id from public.tickets where order_id = pgtap_e02p.id('o6') and delegate_id is null;
select is((select user_id from public.delegates where email = 'mt.buyer@example.com'),
  '00000000-0000-4000-8000-0000000e02f1'::uuid, 'fixture: the buyer''s delegate is linked');

set local role authenticated;
set local "request.jwt.claims" to '{"sub":"00000000-0000-4000-8000-0000000e02f1","role":"authenticated"}';
select results_eq(
  $$ select id, state, holder_name, ticket_type, event_title, event_venue from public.my_tickets() $$,
  $$ select * from (values
       (pgtap_e02p.id('t_new'), 'active'::text, 'Seat 1'::text, 'pgTAP E02P A'::text, 'pgTAP E02P A'::text, 'Hall P'::text),
       (pgtap_e02p.id('t_legacy'), 'active'::text, 'Pay Buyer'::text, 'pgTAP E02P A'::text, 'pgTAP E02P A'::text, 'Hall P'::text)
     ) v(id, state, holder, tt, title, venue)
     order by v.id $$,
  'my_tickets returns the paid tickets with the type read from tickets.ticket_type_id (holder: the named delegate, else the buyer)'
);
select throws_ok($$ select count(*) from public.checkout_completion_by_event $$, '42501', null,
  'authenticated cannot read checkout_completion_by_event');
select throws_ok($$ select count(*) from public.payfast_fee_share $$, '42501', null, 'authenticated cannot read payfast_fee_share');
select throws_ok($$ select count(*) from public.payment_notices $$, '42501', null, 'authenticated cannot read payment_notices');
select throws_ok($$ select public.apply_payment(gen_random_uuid(), 'payfast', 'x', 1, 0) $$, '42501', null,
  'authenticated cannot call apply_payment');
select throws_ok($$ select public.record_payment_notice('x', 'y') $$, '42501', null, 'authenticated cannot call record_payment_notice');
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.checkout_completion_by_event $$, '42501', null,
  'anon cannot read checkout_completion_by_event');
select throws_ok($$ select count(*) from public.payfast_fee_share $$, '42501', null, 'anon cannot read payfast_fee_share');
select throws_ok($$ select count(*) from public.payments $$, '42501', null, 'anon cannot read payments');
reset role;
set local "request.jwt.claims" to '';

-- ---------------------------------------------------------------------------
-- OKR views (OKR-1, OKR-8)
-- ---------------------------------------------------------------------------
insert into pgtap_e02p.ids select 'okr1_a', pgtap_e02p.hold('pgTAP E02P OKR1', 1);
insert into pgtap_e02p.ids select 'okr1_b', pgtap_e02p.hold('pgTAP E02P OKR1', 1);
insert into pgtap_e02p.ids select 'okr1_c', pgtap_e02p.hold('pgTAP E02P OKR1', 1);
insert into pgtap_e02p.ids select 'okr2_a', pgtap_e02p.hold('pgTAP E02P OKR2', 1);
select lives_ok($$ select pgtap_e02p.details(pgtap_e02p.id('okr1_a'), 'pgTAP E02P OKR1', 'okr.buyer@example.com', array['okr.seat@example.com']) $$,
  'fixture: OKR order details');
select lives_ok($$ select public.apply_payment(pgtap_e02p.id('okr1_a'), 'payfast', 'pf-e02-okr', 10000, 300) $$,
  'fixture: one OKR order paid');

select results_eq(
  $$ select event_id, started, paid, completion from public.checkout_completion_by_event
      where event_id in (select id from public.events where slug in ('pgtap-e02p-okr1', 'pgtap-e02p-okr2'))
      order by event_id $$,
  $$ values ((select id from public.events where slug = 'pgtap-e02p-okr1'), 3, 1, 0.3333::numeric),
            ((select id from public.events where slug = 'pgtap-e02p-okr2'), 1, 0, 0.0000::numeric) $$,
  'checkout_completion_by_event: one row per event with started, paid and completion'
);
select results_eq(
  $$ select started, paid from public.checkout_completion_by_event
      where event_id = (select id from public.events where slug = 'pgtap-e02p-b') $$,
  $$ values (4, 2) $$,
  'event B: four checkouts started (o2 eft-paid, o3 pending, o4 paid after expiry, o5 failed), two paid'
);
select results_eq(
  $$ select fee_cents, amount_cents, share from public.payfast_fee_share $$,
  $$ select coalesce(sum(fee_cents), 0)::bigint, coalesce(sum(amount_cents), 0)::bigint,
            round(sum(fee_cents)::numeric / nullif(sum(amount_cents), 0), 4)
       from public.payments where method = 'payfast' $$,
  'payfast_fee_share sums PayFast fees and takings and their share'
);
select cmp_ok((select fee_cents from public.payfast_fee_share), '>=', 1610::bigint + 230 + 300,
  'it includes this test''s PayFast fees');
select cmp_ok((select amount_cents from public.payfast_fee_share), '<', (select sum(amount_cents) from public.payments)::bigint,
  'it leaves out the EFT payment');

select * from finish();
rollback;
