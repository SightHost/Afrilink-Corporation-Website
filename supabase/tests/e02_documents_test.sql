-- pgTAP: E02 tax documents (INV-7, INV-8, INV-12, INV-16, INV-17; AD-9, AD-11,
-- AD-12, AD-13, AD-14, AD-20, AD-27; E02-REQ-35..45, 47, 48).
-- Checks 20261217000000_e02_documents.sql: the tables, policies and grants;
-- one tax invoice per payment, issued inside apply_payment; the shared number
-- series with no gaps when payments roll back; the snapshot (supplier, buyer,
-- lines, VAT) and that later edits never reach it; update, delete and truncate
-- refused; the VAT rate at payment time; the billing address rule above
-- R5,000; the render job RPCs (stored once, one email; refused once, no
-- email); the console's refused list; and who may read a document.
-- Payments here run one after another in one transaction: rolled-back
-- payments are subtransactions. Truly concurrent payments queue on the
-- counter row's lock (AD-11); that waiting is not something pgTAP can show.
-- Run with `npx supabase test db` against the local stack (Docker); CI runs it
-- in the `pgtap` job. Everything happens in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------
select has_table('public', 'document_counters', 'document_counters table exists');
select has_table('public', 'documents', 'documents table exists');
select has_table('public', 'document_renders', 'document_renders table exists');
select columns_are('public', 'document_counters', array['series', 'last_number'], 'document_counters has its columns');
select columns_are('public', 'documents', array[
  'id', 'kind', 'number', 'order_id', 'payment_id', 'issued_at', 'vat_rate_bp', 'supplier', 'buyer', 'lines',
  'gross_cents', 'vat_cents'
], 'documents has its columns');
select columns_are('public', 'document_renders', array[
  'id', 'document_id', 'status', 'storage_path', 'size_bytes', 'missing', 'recorded_at'
], 'document_renders has its columns');
select has_column('public', 'orders', c, format('orders.%s exists', c))
  from unnest(array['billing_address', 'buyer_vat_number']::name[]) as c;
select col_is_unique('public', 'documents', 'number', 'a document number is used once');
select col_is_unique('public', 'document_renders', 'document_id', 'one render row per document');
select col_is_unique('public', 'document_renders', 'storage_path', 'one document per stored path');
select has_index('public', 'documents', 'documents_invoice_per_payment', 'one tax invoice per payment (unique index)');
select fk_ok('public', 'documents', 'order_id', 'public', 'orders', 'id');
select fk_ok('public', 'documents', 'payment_id', 'public', 'payments', 'id');
select fk_ok('public', 'document_renders', 'document_id', 'public', 'documents', 'id');
select results_eq($$ select series from public.document_counters $$, $$ values ('tax'::text) $$,
  'one number series: tax (shared by invoices and credit notes, AD-11)');
select has_trigger('public', 'documents', 'documents_no_update_delete', 'documents refuses update and delete by trigger');
select has_trigger('public', 'documents', 'documents_no_truncate', 'documents refuses truncate by trigger');
select has_trigger('public', 'documents', 'documents_audit_manual_edit', 'documents has the manual-edit trigger');
select has_trigger('public', 'document_renders', 'document_renders_audit_manual_edit', 'document_renders has the manual-edit trigger');

-- ---------------------------------------------------------------------------
-- RLS, policies and grants (AD-8, AD-12)
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = format('public.%I', t)::regclass), format('RLS is on for %s', t))
  from unnest(array['document_counters', 'documents', 'document_renders']) as t;
select policies_are('public', 'documents', array['people read documents they may see'], 'documents has its one read policy');
select policies_are('public', 'document_renders', array['people read renders of documents they may see'],
  'document_renders has its one read policy');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'document_counters'), 0,
  'document_counters has no policies (server-only)');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('documents', 'document_renders')
             and (roles <> array['authenticated']::name[] or cmd <> 'SELECT')), 0,
  'the document policies are select-only, for authenticated only');

select ok(not has_table_privilege(r, format('public.%I', t), p), format('%s holds no %s on %s', r, p, t))
  from unnest(array['anon', 'authenticated', 'service_role']) as r,
       unnest(array['document_counters', 'documents', 'document_renders']) as t,
       unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p;
select ok(has_table_privilege('authenticated', format('public.%I', t), 'select'), format('authenticated may select %s (under RLS)', t))
  from unnest(array['documents', 'document_renders']) as t;
select ok(not has_table_privilege('authenticated', 'public.document_counters', 'select'), 'authenticated cannot select document_counters');
select ok(not has_table_privilege('anon', format('public.%I', t), 'select'), format('anon cannot select %s', t))
  from unnest(array['document_counters', 'documents', 'document_renders']) as t;
select ok(has_table_privilege('service_role', format('public.%I', t), 'select'), format('service_role can read %s', t))
  from unnest(array['document_counters', 'documents', 'document_renders']) as t;

-- The private bucket and its read policy, which uses the same rule as the table (AD-12)
select results_eq(
  $$ select id::text, public from storage.buckets where id = 'documents' $$,
  $$ values ('documents'::text, false) $$,
  'the documents bucket exists and is private');
select is(
  (select count(*)::int from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'people read stored documents they may see'
      and cmd = 'SELECT' and roles = array['authenticated']::name[]
      and qual like '%can_read_document%' and qual like '%documents%'),
  1, 'storage.objects has the documents read policy, built on can_read_document');

-- ---------------------------------------------------------------------------
-- Functions (AD-27)
-- ---------------------------------------------------------------------------
create temp table t_server (sig regprocedure);
insert into t_server values
  ('public.pending_document_renders(integer)'),
  ('public.record_document_stored(uuid, text, integer, text)'),
  ('public.record_document_refused(uuid, text[])');
create temp table t_internal (sig regprocedure);
insert into t_internal values
  ('public.issue_tax_invoice(uuid, uuid, integer, text)'),
  ('public.documents_immutable()');

select ok((select prosecdef from pg_proc where oid = sig), format('%s is security definer', sig))
  from (select sig from t_server union all select sig from t_internal
        union all select 'public.can_read_document(uuid)'::regprocedure) f;
select ok((select 'search_path=""' = any(proconfig) from pg_proc where oid = sig), format('%s sets search_path to empty', sig))
  from (select sig from t_server union all select sig from t_internal
        union all select 'public.can_read_document(uuid)'::regprocedure) f;
select ok(has_function_privilege('service_role', sig, 'execute'), format('service_role can execute %s', sig)) from t_server;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_server, unnest(array['anon', 'authenticated']) as r;
select ok(not has_function_privilege(r, sig, 'execute'), format('%s cannot execute %s', r, sig))
  from t_internal, unnest(array['anon', 'authenticated', 'service_role']) as r;
select ok(has_function_privilege('authenticated', 'public.can_read_document(uuid)', 'execute'), 'authenticated can execute can_read_document');
select ok(not has_function_privilege('anon', 'public.can_read_document(uuid)', 'execute'), 'anon cannot execute can_read_document');
select ok(
  not exists (
    select 1
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where (p.oid in (select sig from t_server) or p.oid in (select sig from t_internal)
            or p.oid = 'public.can_read_document(uuid)'::regprocedure)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'PUBLIC holds no execute grant on the document functions'
);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
update public.settings
   set value = '{"legal_name": "pgTAP Supplier (Pty) Ltd", "vat_number": "4000000001", "address_lines": ["1 Test Street", "Sandton", "2196"]}'::jsonb
 where key = 'supplier_details';

insert into public.events (slug, title, starts_at, venue, city, published) values
  ('pgtap-e02d', 'pgTAP Docs Event', now() + interval '30 days', 'Hall D', 'Durban', true);
insert into public.ticket_types (event_id, name, price_cents, capacity)
select e.id, v.name, v.price, 100
  from public.events e
  join (values ('pgTAP Doc A', 350000), ('pgTAP Doc B', 10000), ('pgTAP Doc Edge', 250000), ('pgTAP Doc Over', 250001)) as v(name, price)
    on e.slug = 'pgtap-e02d';

create schema pgtap_e02d;
grant usage on schema pgtap_e02d to authenticated, anon;
create table pgtap_e02d.ids (k text primary key, id uuid not null);
grant select on pgtap_e02d.ids to authenticated;
create function pgtap_e02d.id(p_k text) returns uuid
language sql stable as $f$ select id from pgtap_e02d.ids where k = p_k $f$;
create function pgtap_e02d.tt(p_name text) returns bigint
language sql stable as $f$ select id from public.ticket_types where name = p_name $f$;
create function pgtap_e02d.hold(p_name text, p_qty int) returns uuid
language sql volatile as $f$
  select (public.create_checkout_order(jsonb_build_array(jsonb_build_object(
            'ticket_type_id', pgtap_e02d.tt(p_name), 'quantity', p_qty))) ->> 'order_id')::uuid
$f$;
-- Buyer "Doc Buyer" with p_extra merged in (billing_address, vat_number); one seat per email
create function pgtap_e02d.details(p_order uuid, p_name text, p_email text, p_seats text[], p_extra jsonb default '{}'::jsonb)
returns jsonb
language sql volatile as $f$
  select public.submit_checkout_details(
    p_order,
    jsonb_build_object('first_name', 'Doc', 'last_name', 'Buyer', 'email', p_email) || coalesce(p_extra, '{}'::jsonb),
    (select jsonb_agg(jsonb_build_object('ticket_type_id', pgtap_e02d.tt(p_name),
                                         'first_name', 'Seat', 'last_name', s.n::text, 'email', s.email) order by s.n)
       from unnest(p_seats) with ordinality as s(email, n)),
    '{"given": true, "wording_version": "pgtap-v1"}'::jsonb)
$f$;
-- "INV-000042" for 42
create function pgtap_e02d.inv(p_n bigint) returns text
language sql immutable as $f$ select 'INV-' || lpad(p_n::text, greatest(6, length(p_n::text)), '0') $f$;
grant execute on function pgtap_e02d.id(text) to authenticated;

-- Other tests roll back, so the series normally starts at 0; the checks only need the starting point
create temp table t_n0 as select last_number as n from public.document_counters where series = 'tax';

-- ---------------------------------------------------------------------------
-- One tax invoice per payment, in apply_payment's transaction (E02-REQ-35, 36, 37, 41)
-- ---------------------------------------------------------------------------
insert into pgtap_e02d.ids select 'o1', pgtap_e02d.hold('pgTAP Doc A', 2);
select lives_ok(
  $$ select pgtap_e02d.details(pgtap_e02d.id('o1'), 'pgTAP Doc A', 'doc.buyer@example.com',
       array['doc.seat1@example.com', 'doc.seat2@example.com'],
       '{"billing_address": {"line1": " 12 Example Road ", "line2": "Rosebank", "city": "Johannesburg", "postal_code": "2196"},
         "vat_number": "4123 456 789"}'::jsonb) $$,
  'fixture: an order of R7,000 with a billing address and VAT number');
select results_eq(
  $$ select billing_address, buyer_vat_number from public.orders where id = pgtap_e02d.id('o1') $$,
  $$ values ('{"line1": "12 Example Road", "line2": "Rosebank", "city": "Johannesburg", "postal_code": "2196"}'::jsonb, '4123456789'::text) $$,
  'the order keeps the trimmed billing address and the VAT number without spaces');
select is(
  (select changed_fields from public.audit_log
    where action = 'submit_checkout_details' and entity = 'orders' and entity_id = pgtap_e02d.id('o1')::text),
  array['buyer_name', 'buyer_email', 'buyer_phone', 'buyer_delegate_id', 'billing_address', 'buyer_vat_number']::text[],
  'the audit row names the billing fields too');

select is((select count(*)::int from public.documents where order_id = pgtap_e02d.id('o1')), 0, 'no invoice before payment');
create temp table t_pay1 as
select public.apply_payment(pgtap_e02d.id('o1'), 'payfast', 'pf-e02d-1', 700000, 1610) as r;
insert into pgtap_e02d.ids select 'd1', (r ->> 'invoice_id')::uuid from t_pay1;

select is((select count(*)::int from public.documents where order_id = pgtap_e02d.id('o1')), 1, 'the payment issued exactly one document');
select results_eq(
  $$ select kind, number, order_id, payment_id, issued_at = now(), vat_rate_bp, gross_cents, vat_cents
       from public.documents where id = pgtap_e02d.id('d1') $$,
  $$ select 'tax_invoice'::text, pgtap_e02d.inv((select n from t_n0) + 1), pgtap_e02d.id('o1'),
            (select (r ->> 'payment_id')::uuid from t_pay1), true, 1500, 700000, 91304 $$,
  'a tax invoice INV-NNNNNN for the payment, with the next number, 15% and the order''s gross and VAT');
select is((select last_number from public.document_counters where series = 'tax'), (select n + 1 from t_n0),
  'the series moved on by one');
select is((select supplier from public.documents where id = pgtap_e02d.id('d1')),
  '{"legal_name": "pgTAP Supplier (Pty) Ltd", "vat_number": "4000000001", "address_lines": ["1 Test Street", "Sandton", "2196"]}'::jsonb,
  'the snapshot holds the supplier''s legal name, VAT number and address');
select is((select buyer from public.documents where id = pgtap_e02d.id('d1')),
  '{"name": "Doc Buyer", "email": "doc.buyer@example.com", "address_lines": ["12 Example Road", "Rosebank", "Johannesburg 2196"],
    "vat_number": "4123456789", "is_vat_vendor": true}'::jsonb,
  'the snapshot holds the buyer''s name, address and VAT number');
select is((select lines from public.documents where id = pgtap_e02d.id('d1')),
  '[{"description": "pgTAP Doc A — pgTAP Docs Event", "quantity": 2, "unit_gross_cents": 350000, "gross_cents": 700000,
     "vat_cents": 91304, "vat_rate_bp": 1500}]'::jsonb,
  'one line per order line: the sum of its two tickets, VAT 2 x round(350000 x 1500 / 11500)');
select is((select vat_cents from public.documents where id = pgtap_e02d.id('d1')),
  (select sum(vat_cents)::int from public.tickets where order_id = pgtap_e02d.id('o1')),
  'the invoice VAT is the sum of its tickets'' VAT (INV-8)');
select results_eq(
  $$ select actor_kind, job, source from public.audit_log
      where action = 'issue_tax_invoice' and entity = 'documents' and entity_id = pgtap_e02d.id('d1')::text $$,
  $$ values ('system'::text, 'payfast-itn'::text, 'function'::text) $$,
  'issuing the invoice writes one audit row (job payfast-itn)');
select is((select count(*)::int from public.audit_log where source = 'sql' and entity_id = pgtap_e02d.id('d1')::text), 0,
  'and no sql row');

-- A repeat of the same payment issues nothing (AD-9)
select is(public.apply_payment(pgtap_e02d.id('o1'), 'payfast', 'pf-e02d-1', 700000, 1610), (select r from t_pay1),
  'a repeated payment returns the stored result, invoice id included');
select is((select count(*)::int from public.documents where order_id = pgtap_e02d.id('o1')), 1, 'still one document');
select is((select last_number from public.document_counters where series = 'tax'), (select n + 1 from t_n0), 'no number was taken');

-- A refused payment takes no number
insert into pgtap_e02d.ids select 'o2', pgtap_e02d.hold('pgTAP Doc B', 1);
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('o2'), 'pgTAP Doc B', 'doc.eft@example.com', array['doc.eft.seat@example.com']) $$,
  'fixture: an order of R100 with no billing details');
select throws_ok($$ select public.apply_payment(pgtap_e02d.id('o2'), 'eft', 'eft-e02d-wrong', 9999, 0) $$,
  'P0001', 'AMOUNT_MISMATCH', 'a payment of the wrong amount is refused');
select is((select last_number from public.document_counters where series = 'tax'), (select n + 1 from t_n0),
  'a refused payment leaves the series where it was');

-- An EFT payment: the next number, no buyer address or VAT number
create temp table t_pay2 as
select public.apply_payment(pgtap_e02d.id('o2'), 'eft', 'eft-e02d-1', 10000, 0) as r;
insert into pgtap_e02d.ids select 'd2', (r ->> 'invoice_id')::uuid from t_pay2;
select is((select number from public.documents where id = pgtap_e02d.id('d2')), pgtap_e02d.inv((select n from t_n0) + 2),
  'the next payment gets the next number');
select is((select buyer from public.documents where id = pgtap_e02d.id('d2')),
  '{"name": "Doc Buyer", "email": "doc.eft@example.com", "address_lines": null, "vat_number": null, "is_vat_vendor": false}'::jsonb,
  'with no billing details the snapshot has no address and no VAT number');
select is((select job from public.audit_log where action = 'issue_tax_invoice' and entity_id = pgtap_e02d.id('d2')::text), 'eft',
  'an EFT payment''s invoice is audited under job eft');

-- ---------------------------------------------------------------------------
-- The snapshot never follows later edits (E02-REQ-37, INV-16)
-- ---------------------------------------------------------------------------
create temp table t_snap as select to_jsonb(d) as doc from public.documents d where d.id = pgtap_e02d.id('d1');
update public.delegates set first_name = 'Renamed', last_name = 'Person' where email = 'doc.buyer@example.com';
update public.events set title = 'pgTAP Docs Event (renamed)' where slug = 'pgtap-e02d';
update public.settings
   set value = '{"legal_name": "Another Name", "vat_number": "4000000002", "address": "9 Other Road\n Cape Town \n8001"}'::jsonb
 where key = 'supplier_details';
select is((select to_jsonb(d) from public.documents d where d.id = pgtap_e02d.id('d1')), (select doc from t_snap),
  'after the delegate, the event and the supplier setting change, the invoice is as it was issued');

-- ---------------------------------------------------------------------------
-- Update, delete and truncate are refused for every role (E02-REQ-38, INV-16)
-- ---------------------------------------------------------------------------
select throws_ok($$ update public.documents set gross_cents = 1 where id = pgtap_e02d.id('d1') $$,
  'P0001', 'DOCUMENT_IMMUTABLE', 'the table owner cannot update a document');
select throws_ok($$ update public.documents set buyer = '{}'::jsonb where id = pgtap_e02d.id('d1') $$,
  'P0001', 'DOCUMENT_IMMUTABLE', 'nor change its buyer');
select throws_ok($$ delete from public.documents where id = pgtap_e02d.id('d1') $$,
  'P0001', 'DOCUMENT_IMMUTABLE', 'the table owner cannot delete a document');
select throws_ok($$ truncate public.documents, public.document_renders $$,
  'P0001', 'DOCUMENT_IMMUTABLE', 'the table owner cannot truncate documents');
set local role service_role;
select throws_ok($$ update public.documents set gross_cents = 1 $$, '42501', null, 'service_role cannot update documents');
select throws_ok($$ delete from public.documents $$, '42501', null, 'service_role cannot delete documents');
select throws_ok($$ insert into public.documents (kind, number, order_id, vat_rate_bp, supplier, buyer, lines, gross_cents, vat_cents)
                    select 'tax_invoice', 'INV-999999', order_id, 1500, '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, 1, 0 from public.documents limit 1 $$,
  '42501', null, 'service_role cannot insert a document by hand');
select throws_ok($$ update public.document_counters set last_number = 0 $$, '42501', null, 'service_role cannot move the series');
select throws_ok($$ select public.issue_tax_invoice(gen_random_uuid(), null, 1500, 'x') $$, '42501', null,
  'service_role cannot call issue_tax_invoice outside a payment');
reset role;
set local role authenticated;
select throws_ok($$ update public.documents set gross_cents = 1 $$, '42501', null, 'authenticated cannot update documents');
select throws_ok($$ delete from public.documents $$, '42501', null, 'authenticated cannot delete documents');
reset role;
select is((select to_jsonb(d) from public.documents d where d.id = pgtap_e02d.id('d1')), (select doc from t_snap),
  'after every attempt the invoice is unchanged');

-- ---------------------------------------------------------------------------
-- No gaps when payments roll back (E02-REQ-36, INV-12, AD-11): 20 payments,
-- 6 of them rolled back after their invoice was issued
-- ---------------------------------------------------------------------------
create temp table t_gap0 as select last_number as n from public.document_counters where series = 'tax';
do $$
declare
  v_o uuid;
begin
  for i in 1..20 loop
    v_o := pgtap_e02d.hold('pgTAP Doc B', 1);
    perform pgtap_e02d.details(v_o, 'pgTAP Doc B', format('doc.gap%s@example.com', i), array[format('doc.gap.seat%s@example.com', i)]);
    begin
      perform public.apply_payment(v_o, 'payfast', 'pf-e02d-gap-' || i, 10000, 0);
      if i % 3 = 0 then
        raise exception 'pgtap rollback';
      end if;
    exception when others then
      if sqlerrm <> 'pgtap rollback' then
        raise;
      end if;
    end;
  end loop;
end $$;

select is((select last_number from public.document_counters where series = 'tax'), (select n + 14 from t_gap0),
  '14 payments committed, so the series moved on by exactly 14');
select results_eq(
  $$ select d.number from public.documents d join public.payments p on p.id = d.payment_id
      where p.source_ref like 'pf-e02d-gap-%' order by d.number $$,
  $$ select pgtap_e02d.inv(g) from generate_series((select n + 1 from t_gap0), (select n + 14 from t_gap0)) as g order by 1 $$,
  'their invoices carry 14 consecutive numbers: a rolled-back payment gave its number back');
select is((select count(*)::int from public.payments where source_ref like 'pf-e02d-gap-%'), 14, 'the 6 rolled-back payments left no payment');
select results_eq(
  $$ select number from public.documents
      where substring(number from '[0-9]+$')::bigint > (select n from t_n0) order by number $$,
  $$ select pgtap_e02d.inv(g) from generate_series((select n + 1 from t_n0),
                                                   (select last_number from public.document_counters where series = 'tax')) as g order by 1 $$,
  'every number issued in this test is present: no number is missing and none is used twice');
select is(
  (select count(*)::int from (select payment_id from public.documents where kind = 'tax_invoice' group by payment_id having count(*) > 1) x),
  0, 'no payment has two invoices');
select is(
  (select count(*)::int from public.payments p
    where not exists (select 1 from public.documents d where d.payment_id = p.id and d.kind = 'tax_invoice')
      and p.id in (select id from public.payments where source_ref like 'pf-e02d-%' or source_ref like 'eft-e02d-%')),
  0, 'every payment in this test has its invoice');

-- ---------------------------------------------------------------------------
-- The VAT rate at payment time (E02-REQ-39, AD-13)
-- ---------------------------------------------------------------------------
insert into public.tax_rates (rate_bp, effective_from) values (1700, now() + interval '1 day');
insert into pgtap_e02d.ids select 'o3', pgtap_e02d.hold('pgTAP Doc B', 1);
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('o3'), 'pgTAP Doc B', 'doc.rate1@example.com', array['doc.rate1.seat@example.com']) $$,
  'fixture: an order paid the day before a new rate starts');
insert into pgtap_e02d.ids
select 'd3', (public.apply_payment(pgtap_e02d.id('o3'), 'payfast', 'pf-e02d-rate-1', 10000, 0) ->> 'invoice_id')::uuid;
select results_eq(
  $$ select vat_rate_bp, vat_cents, (lines -> 0 ->> 'vat_rate_bp')::int from public.documents where id = pgtap_e02d.id('d3') $$,
  $$ values (1500, public.vat_of(10000, 1500), 1500) $$,
  'a rate that starts tomorrow does not apply to a payment today');

insert into public.tax_rates (rate_bp, effective_from) values (1600, now() - interval '1 minute');
insert into pgtap_e02d.ids select 'o4', pgtap_e02d.hold('pgTAP Doc B', 1);
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('o4'), 'pgTAP Doc B', 'doc.rate2@example.com', array['doc.rate2.seat@example.com']) $$,
  'fixture: an order paid once a new rate is in force');
insert into pgtap_e02d.ids
select 'd4', (public.apply_payment(pgtap_e02d.id('o4'), 'payfast', 'pf-e02d-rate-2', 10000, 0) ->> 'invoice_id')::uuid;
select results_eq(
  $$ select vat_rate_bp, vat_cents, (lines -> 0 ->> 'vat_rate_bp')::int, (lines -> 0 ->> 'vat_cents')::int
       from public.documents where id = pgtap_e02d.id('d4') $$,
  $$ values (1600, public.vat_of(10000, 1600), 1600, public.vat_of(10000, 1600)) $$,
  'once a new rate is in force, the invoice uses it');
select cmp_ok(public.vat_of(10000, 1600), '<>', public.vat_of(10000, 1500), 'fixture: the two rates give different VAT');
select is((select vat_rate_bp from public.documents where id = pgtap_e02d.id('d3')), 1500, 'the earlier invoice keeps its rate');
-- The supplier setting was changed above to the one-string address form
select is((select supplier from public.documents where id = pgtap_e02d.id('d4')),
  '{"legal_name": "Another Name", "vat_number": "4000000002", "address_lines": ["9 Other Road", "Cape Town", "8001"]}'::jsonb,
  'a supplier address kept as one string is split into its lines');

-- ---------------------------------------------------------------------------
-- A missing supplier setting never fails a payment (E02-REQ-43): the invoice
-- is issued without the fields and the render job refuses it
-- ---------------------------------------------------------------------------
update public.settings set value = '{}'::jsonb where key = 'supplier_details';
insert into pgtap_e02d.ids select 'o5', pgtap_e02d.hold('pgTAP Doc B', 1);
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('o5'), 'pgTAP Doc B', 'doc.nosupplier@example.com', array['doc.nosupplier.seat@example.com']) $$,
  'fixture: an order paid while the supplier details are missing');
insert into pgtap_e02d.ids
select 'd5', (public.apply_payment(pgtap_e02d.id('o5'), 'payfast', 'pf-e02d-nosupplier', 10000, 0) ->> 'invoice_id')::uuid;
select is((select status from public.orders where id = pgtap_e02d.id('o5')), 'paid', 'the payment still succeeds');
select is((select supplier from public.documents where id = pgtap_e02d.id('d5')),
  '{"legal_name": null, "vat_number": null, "address_lines": []}'::jsonb,
  'the snapshot records the supplier fields as missing');

-- ---------------------------------------------------------------------------
-- Billing address above R5,000 (E02-REQ-40, 41)
-- ---------------------------------------------------------------------------
insert into pgtap_e02d.ids select 'edge', pgtap_e02d.hold('pgTAP Doc Edge', 2);
select is((select amount_cents from public.orders where id = pgtap_e02d.id('edge')), 500000, 'fixture: an order of exactly R5,000');
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('edge'), 'pgTAP Doc Edge', 'doc.edge@example.com', array['e1@example.com', 'e2@example.com']) $$,
  'exactly R5,000 needs no billing address');
select results_eq(
  $$ select billing_address, buyer_vat_number from public.orders where id = pgtap_e02d.id('edge') $$,
  $$ values (null::jsonb, null::text) $$, 'and stores none');

insert into pgtap_e02d.ids select 'over', pgtap_e02d.hold('pgTAP Doc Over', 2);
select is((select amount_cents from public.orders where id = pgtap_e02d.id('over')), 500002, 'fixture: an order of R5,000.02');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com']) $$,
  'P0001', 'BILLING_ADDRESS_REQUIRED', 'above R5,000 with no billing address → BILLING_ADDRESS_REQUIRED');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                      '{"billing_address": null}'::jsonb) $$,
  'P0001', 'BILLING_ADDRESS_REQUIRED', 'a null billing address counts as none');
select is((select buyer_email from public.orders where id = pgtap_e02d.id('over')), null, 'the refused details were not stored');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                      '{"billing_address": "12 Example Road"}'::jsonb) $$,
  'P0001', 'INVALID_BILLING_DETAILS', 'a billing address that is not an object → INVALID_BILLING_DETAILS');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                      '{"billing_address": {"line1": "12 Example Road", "city": " ", "postal_code": "2196"}}'::jsonb) $$,
  'P0001', 'INVALID_BILLING_DETAILS', 'a billing address without a city → INVALID_BILLING_DETAILS');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                      '{"billing_address": {"line1": "", "city": "Johannesburg", "postal_code": "2196"}}'::jsonb) $$,
  'P0001', 'INVALID_BILLING_DETAILS', 'a billing address without a street line → INVALID_BILLING_DETAILS');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                      '{"billing_address": {"line1": "12 Example Road", "city": "Johannesburg", "postal_code": "2!"}}'::jsonb) $$,
  'P0001', 'INVALID_BILLING_DETAILS', 'a bad postal code → INVALID_BILLING_DETAILS');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                      '{"billing_address": {"line1": "12 Example Road", "city": "Johannesburg", "postal_code": "2196"}, "vat_number": "1234567890"}'::jsonb) $$,
  'P0001', 'INVALID_BILLING_DETAILS', 'a VAT number that does not start with 4 → INVALID_BILLING_DETAILS');
select throws_ok($$ select pgtap_e02d.details(pgtap_e02d.id('edge'), 'pgTAP Doc Edge', 'doc.edge@example.com', array['e1@example.com', 'e2@example.com'],
                      '{"vat_number": "412345678"}'::jsonb) $$,
  'P0001', 'INVALID_BILLING_DETAILS', 'a VAT number of 9 digits → INVALID_BILLING_DETAILS, at any order total');
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('over'), 'pgTAP Doc Over', 'doc.over@example.com', array['v1@example.com', 'v2@example.com'],
                     '{"billing_address": {"line1": "12 Example Road", "city": "Johannesburg", "postal_code": "2196"}}'::jsonb) $$,
  'above R5,000 with a billing address the details are accepted');
select results_eq(
  $$ select billing_address, buyer_vat_number from public.orders where id = pgtap_e02d.id('over') $$,
  $$ values ('{"line1": "12 Example Road", "city": "Johannesburg", "postal_code": "2196"}'::jsonb, null::text) $$,
  'the address is stored without an empty second line; no VAT number');
-- Optional below the threshold, kept when given, dropped again when a repeat leaves it out
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('edge'), 'pgTAP Doc Edge', 'doc.edge@example.com', array['e1@example.com', 'e2@example.com'],
                     '{"billing_address": {"line1": "1 Low Road", "city": "Durban", "postal_code": "4001"}, "vat_number": "4999999999"}'::jsonb) $$,
  'a small order may give billing details');
select results_eq(
  $$ select billing_address ->> 'city', buyer_vat_number from public.orders where id = pgtap_e02d.id('edge') $$,
  $$ values ('Durban'::text, '4999999999'::text) $$, 'and they are stored');
select lives_ok($$ select pgtap_e02d.details(pgtap_e02d.id('edge'), 'pgTAP Doc Edge', 'doc.edge@example.com', array['e1@example.com', 'e2@example.com']) $$,
  'a repeat without them is accepted');
select results_eq(
  $$ select billing_address, buyer_vat_number from public.orders where id = pgtap_e02d.id('edge') $$,
  $$ values (null::jsonb, null::text) $$, 'and clears them');

-- ---------------------------------------------------------------------------
-- Render job RPCs (E02-REQ-42..45, AD-12, AD-14)
-- ---------------------------------------------------------------------------
select results_eq(
  $$ select number from public.pending_document_renders(100) $$,
  $$ select d.number from public.documents d
      where d.kind = 'tax_invoice' and not exists (select 1 from public.document_renders r where r.document_id = d.id)
      order by d.issued_at, d.number limit 100 $$,
  'pending_document_renders lists the invoices with no render row, oldest first');
select ok(pgtap_e02d.id('d1') in (select id from public.pending_document_renders(100)), 'a new invoice is pending');
select is((select count(*)::int from public.pending_document_renders(2)), 2, 'the batch size is a parameter');

create temp table t_link as
select '/api/links/documents/' || pgtap_e02d.id('d1')::text || '?exp=1900000000&sig=' || repeat('a', 43) as path;

select throws_ok($$ select public.record_document_stored(gen_random_uuid(), 'tax_invoice/x.pdf', 10, '/x') $$,
  'P0001', 'DOCUMENT_NOT_FOUND', 'an unknown document → DOCUMENT_NOT_FOUND');
select throws_ok($$ select public.record_document_stored(pgtap_e02d.id('d1'), '../secrets.pdf', 4821, (select path from t_link)) $$,
  'P0001', 'INVALID_DOCUMENT_RENDER', 'a storage path outside <kind>/<id>.pdf → INVALID_DOCUMENT_RENDER');
select throws_ok($$ select public.record_document_stored(pgtap_e02d.id('d1'), 'tax_invoice/' || pgtap_e02d.id('d1')::text || '.pdf', 0, (select path from t_link)) $$,
  'P0001', 'INVALID_DOCUMENT_RENDER', 'an empty PDF → INVALID_DOCUMENT_RENDER');
select throws_ok($$ select public.record_document_stored(pgtap_e02d.id('d1'), 'tax_invoice/' || pgtap_e02d.id('d1')::text || '.pdf', 4821,
                      '/api/links/documents/' || pgtap_e02d.id('d2')::text || '?exp=1900000000&sig=' || repeat('a', 43)) $$,
  'P0001', 'INVALID_DOCUMENT_RENDER', 'a link signed for another document → INVALID_DOCUMENT_RENDER');
select throws_ok($$ select public.record_document_stored(pgtap_e02d.id('d1'), 'tax_invoice/' || pgtap_e02d.id('d1')::text || '.pdf', 4821,
                      'https://evil.example/api/links/documents/' || pgtap_e02d.id('d1')::text || '?exp=1900000000&sig=' || repeat('a', 43)) $$,
  'P0001', 'INVALID_DOCUMENT_RENDER', 'a link that is not a site path → INVALID_DOCUMENT_RENDER');
select is((select count(*)::int from public.document_renders where document_id = pgtap_e02d.id('d1')), 0, 'the refused calls recorded nothing');
select is((select count(*)::int from public.email_outbox where template = 'tax-invoice'), 0, 'and queued no email');

select is(public.record_document_stored(pgtap_e02d.id('d1'), 'tax_invoice/' || pgtap_e02d.id('d1')::text || '.pdf', 4821, (select path from t_link)),
  true, 'record_document_stored records the stored PDF');
select results_eq(
  $$ select status, storage_path, size_bytes, missing, recorded_at = now() from public.document_renders where document_id = pgtap_e02d.id('d1') $$,
  $$ select 'stored'::text, 'tax_invoice/' || pgtap_e02d.id('d1')::text || '.pdf', 4821, '{}'::text[], true $$,
  'one render row: stored, with the path and size');
select results_eq(
  $$ select template, recipient, order_id, dedupe_key, status,
            data ->> 'link_path', data -> 'invoice' ->> 'number', (data -> 'invoice' ->> 'gross_cents')::int,
            (data -> 'invoice' ->> 'size_bytes')::int, (data -> 'invoice' ->> 'id')::uuid, data -> 'buyer' ->> 'name'
       from public.email_outbox where template = 'tax-invoice' $$,
  $$ select 'tax-invoice'::text, 'doc.buyer@example.com'::text, pgtap_e02d.id('o1'), 'tax-invoice:' || pgtap_e02d.id('d1')::text,
            'pending'::text, (select path from t_link), pgtap_e02d.inv((select n from t_n0) + 1), 700000, 4821,
            pgtap_e02d.id('d1'), 'Doc Buyer'::text $$,
  'the same call queued one tax-invoice email to the buyer with the signed link (E02-REQ-45)');
select ok((select data::text !~* 'attach' from public.email_outbox where template = 'tax-invoice'), 'the email data carries a link, not an attachment');
select results_eq(
  $$ select entity, count(*)::int from public.audit_log
      where action = 'record_document_stored' and job = 'document-render' and source = 'function' group by entity order by entity $$,
  $$ values ('document_renders'::text, 1), ('email_outbox'::text, 1) $$,
  'record_document_stored audits the render row and the email');
select is((select to_jsonb(d) from public.documents d where d.id = pgtap_e02d.id('d1')), (select doc from t_snap),
  'recording the render did not touch the document');

-- Once only (E02-REQ-42)
select is(public.record_document_stored(pgtap_e02d.id('d1'), 'tax_invoice/' || pgtap_e02d.id('d1')::text || '.pdf', 9999, (select path from t_link)),
  false, 'a second call records nothing');
select is((select size_bytes from public.document_renders where document_id = pgtap_e02d.id('d1')), 4821, 'the first render stands');
select is((select count(*)::int from public.email_outbox where template = 'tax-invoice'), 1, 'still one email');
select ok(pgtap_e02d.id('d1') not in (select id from public.pending_document_renders(100)), 'a stored invoice is no longer pending');

-- Refused: a required SA tax field is missing (E02-REQ-43, 44)
select throws_ok($$ select public.record_document_refused(gen_random_uuid(), array['supplier.vat_number']) $$,
  'P0001', 'DOCUMENT_NOT_FOUND', 'refusing an unknown document → DOCUMENT_NOT_FOUND');
select throws_ok($$ select public.record_document_refused(pgtap_e02d.id('d5'), '{}'::text[]) $$,
  'P0001', 'INVALID_DOCUMENT_RENDER', 'a refusal must name what is missing');
select is(public.record_document_refused(pgtap_e02d.id('d5'), array['supplier.legal_name', 'supplier.vat_number']), true,
  'record_document_refused records the refusal');
select results_eq(
  $$ select status, storage_path, size_bytes, missing from public.document_renders where document_id = pgtap_e02d.id('d5') $$,
  $$ values ('refused'::text, null::text, null::int, array['supplier.legal_name', 'supplier.vat_number']::text[]) $$,
  'one render row: refused, naming the missing fields, with no PDF');
select is(public.record_document_refused(pgtap_e02d.id('d5'), array['other']), false, 'a second refusal records nothing');
select is(public.record_document_stored(pgtap_e02d.id('d5'), 'tax_invoice/' || pgtap_e02d.id('d5')::text || '.pdf', 100,
            '/api/links/documents/' || pgtap_e02d.id('d5')::text || '?exp=1900000000&sig=' || repeat('b', 43)),
  false, 'a refused invoice cannot later be recorded as stored');
select is((select count(*)::int from public.email_outbox where template = 'tax-invoice' and order_id = pgtap_e02d.id('o5')), 0,
  'a refused invoice is never emailed');
select ok(pgtap_e02d.id('d5') not in (select id from public.pending_document_renders(100)), 'a refused invoice is not retried');
select is((select job from public.audit_log where action = 'record_document_refused' and entity = 'document_renders'), 'document-render',
  'the refusal is audited (job document-render)');

-- A render row cannot be both or neither
select throws_ok(
  $$ insert into public.document_renders (document_id, status, storage_path) values (pgtap_e02d.id('d2'), 'refused', 'tax_invoice/x.pdf') $$,
  '23514', null, 'a refused render row cannot carry a path');
select throws_ok(
  $$ insert into public.document_renders (document_id, status) values (pgtap_e02d.id('d2'), 'stored') $$,
  '23514', null, 'a stored render row needs its path and size');

-- ---------------------------------------------------------------------------
-- Who may read a document (E02-REQ-47, 48; INV-7; AD-12)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-4000-8000-0000000e02d1', 'doc.buyer@example.com', now()),
  ('00000000-0000-4000-8000-0000000e02d2', 'doc.seat1@example.com', now());
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000e02d3', 'doc-finance@example.com'),
  ('00000000-0000-4000-8000-0000000e02d4', 'doc-team@example.com'),
  ('00000000-0000-4000-8000-0000000e02d5', 'doc-admin@example.com'),
  ('00000000-0000-4000-8000-0000000e02d6', 'doc-checkin@example.com'),
  ('00000000-0000-4000-8000-0000000e02d7', 'doc-plain@example.com');
insert into public.user_roles (user_id, role, event_id) values
  ('00000000-0000-4000-8000-0000000e02d3', 'finance', null),
  ('00000000-0000-4000-8000-0000000e02d4', 'event_team', null),
  ('00000000-0000-4000-8000-0000000e02d5', 'admin', null),
  ('00000000-0000-4000-8000-0000000e02d6', 'checkin_staff', (select id from public.events where slug = 'pgtap-e02d'));
select is((select user_id from public.delegates where email = 'doc.buyer@example.com'),
  '00000000-0000-4000-8000-0000000e02d1'::uuid, 'fixture: the buyer''s confirmed account is linked to their delegate');
select is((select user_id from public.delegates where email = 'doc.seat1@example.com'),
  '00000000-0000-4000-8000-0000000e02d2'::uuid, 'fixture: a named delegate''s confirmed account is linked too');

create table pgtap_e02d.totals as
  select (select count(*)::int from public.documents) as documents,
         (select count(*)::int from public.document_renders) as renders;
grant select on pgtap_e02d.totals to authenticated;
-- Invoice numbers by key, for the roles that cannot read documents
create table pgtap_e02d.nums as
  select i.k, d.number from pgtap_e02d.ids i join public.documents d on d.id = i.id;
grant select on pgtap_e02d.nums to authenticated;
select cmp_ok((select documents from pgtap_e02d.totals), '>=', 19, 'fixture: at least the 19 invoices issued here');
select cmp_ok((select renders from pgtap_e02d.totals), '>=', 2, 'fixture: at least the stored and the refused render');

-- Not security definer: they run as the calling role, so the grant and RLS apply
create function pgtap_e02d.can_read(p_sub uuid, p_doc uuid) returns boolean
language plpgsql volatile as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  return public.can_read_document(p_doc);
end $f$;
create function pgtap_e02d.count_as(p_sub uuid, p_table text) returns int
language plpgsql volatile as $f$
declare n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
  execute format('select count(*)::int from public.%I', p_table) into n;
  return n;
end $f$;
grant execute on function pgtap_e02d.can_read(uuid, uuid) to authenticated;
grant execute on function pgtap_e02d.count_as(uuid, text) to authenticated;

set local role authenticated;
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d1', pgtap_e02d.id('d1')), true, 'the buyer may read their invoice');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d1', pgtap_e02d.id('d2')), false, 'the buyer may not read someone else''s invoice');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d2', pgtap_e02d.id('d1')), false,
  'a delegate named on the order, who did not buy it, may not read its invoice');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d3', pgtap_e02d.id('d1')), true, 'finance may read any invoice');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d4', pgtap_e02d.id('d2')), true, 'the event team may read any invoice');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d6', pgtap_e02d.id('d1')), false, 'check-in staff may not read invoices');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d7', pgtap_e02d.id('d1')), false, 'a signed-in user with no link may not read an invoice');
select is(pgtap_e02d.can_read('00000000-0000-4000-8000-0000000e02d7', null), false, 'can_read_document(null) is false');

select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d1', 'documents'), 1, 'the buyer sees exactly their one document');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d1', 'document_renders'), 1, 'and its one render row');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d2', 'documents'), 0, 'the named delegate sees no documents');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d3', 'documents'), (select documents from pgtap_e02d.totals), 'finance sees every document');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d3', 'document_renders'), (select renders from pgtap_e02d.totals), 'finance sees every render row');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d4', 'documents'), (select documents from pgtap_e02d.totals), 'the event team sees every document');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d6', 'documents'), 0, 'check-in staff see no documents');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d7', 'documents'), 0, 'a plain user sees no documents');
select is(pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d7', 'document_renders'), 0, 'and no render rows');
select throws_ok($$ select pgtap_e02d.count_as('00000000-0000-4000-8000-0000000e02d3', 'document_counters') $$, '42501', null,
  'even finance cannot read the number series');
select throws_ok($$ select public.pending_document_renders(5) $$, '42501', null, 'authenticated cannot call pending_document_renders');
select throws_ok($$ select public.record_document_stored(gen_random_uuid(), 'tax_invoice/x.pdf', 1, '/x') $$, '42501', null,
  'authenticated cannot call record_document_stored');
select throws_ok($$ select public.record_document_refused(gen_random_uuid(), array['x']) $$, '42501', null,
  'authenticated cannot call record_document_refused');
select throws_ok($$ select public.issue_tax_invoice(gen_random_uuid(), null, 1500, 'x') $$, '42501', null,
  'authenticated cannot call issue_tax_invoice');

-- The console's list of refused invoices (E02-REQ-44): numbers only, admin only
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000e02d5","role":"authenticated"}', true);
select ok(public.admin_ops_status() ?& array['pending', 'failed', 'refused_invoices'],
  'admin_ops_status keeps the outbox figures and adds refused_invoices');
select ok(public.admin_ops_status() -> 'refused_invoices' ? (select number from pgtap_e02d.nums where k = 'd5'),
  'the refused invoice is listed by number');
select ok(not (public.admin_ops_status() -> 'refused_invoices' ? (select number from pgtap_e02d.nums where k = 'd1')),
  'a stored invoice is not listed');
select ok((public.admin_ops_status() -> 'refused_invoices')::text !~ '@', 'the list holds no email addresses');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000e02d3","role":"authenticated"}', true);
select throws_ok($$ select public.admin_ops_status() $$, 'P0001', 'FORBIDDEN', 'finance cannot read admin_ops_status');
reset role;

set local role anon;
select throws_ok($$ select count(*) from public.documents $$, '42501', null, 'anon cannot read documents');
select throws_ok($$ select count(*) from public.document_renders $$, '42501', null, 'anon cannot read document_renders');
select throws_ok($$ select public.can_read_document(gen_random_uuid()) $$, '42501', null, 'anon cannot call can_read_document');
reset role;

select * from finish();
rollback;
