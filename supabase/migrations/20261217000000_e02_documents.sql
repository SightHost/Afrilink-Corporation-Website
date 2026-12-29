-- ============================================================================
-- E02 tax documents: one tax invoice per payment, numbered without gaps
-- (INV-7, INV-8, INV-12, INV-16, INV-17; AD-9, AD-11, AD-12, AD-13, AD-14,
-- AD-20, AD-27; E02-REQ-35..49)
--
-- * document_counters: one row per number series. `tax` is shared by tax
--   invoices (INV-NNNNNN) and credit notes (CN-NNNNNN, E04). The row is
--   updated, and so locked, inside the issuing transaction: a rolled-back
--   payment gives its number back and no number is skipped (AD-11).
-- * documents: the immutable snapshot of each issued document: supplier,
--   buyer, lines, VAT and totals as they were at issue (AD-12). Every update,
--   delete and truncate is refused for every role (INV-16). E03 pro-formas and
--   E04 credit notes reuse this table.
-- * document_renders: what the Worker render job did with a snapshot. One
--   row per document, written once: `stored` (the PDF path and size) or
--   `refused` (the SA tax fields the snapshot lacks). It lives beside the
--   document so the document row itself never changes.
-- * orders.billing_address, orders.buyer_vat_number: taken at checkout.
--   submit_checkout_details requires the address when the order total is
--   above R5,000 (E02-REQ-40).
-- * apply_payment issues the invoice in its own transaction, at the VAT rate
--   in force at payment time (E02-REQ-35, 39).
-- * can_read_document(): the one "who may open a document" rule: the buyer's
--   linked account, finance and the event team. The table policy and the
--   storage policy on the private `documents` bucket both use it (AD-12).
-- * record_document_stored() queues the buyer's `tax-invoice` email in the
--   same transaction as the stored-PDF record, once per document (AD-14).
-- * admin_ops_status() now also lists refused invoice numbers (E02-REQ-44).
--
-- Error codes: DOCUMENT_IMMUTABLE, DOCUMENT_NOT_FOUND, INVALID_DOCUMENT_RENDER,
-- BILLING_ADDRESS_REQUIRED, INVALID_BILLING_DETAILS (plus those of
-- submit_checkout_details and apply_payment, unchanged).
-- Audit actions: issue_tax_invoice (job payfast-itn or eft),
-- record_document_stored, record_document_refused (job document-render).
-- Forward-only; checked by supabase/tests/e02_documents_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------
create table public.document_counters (
  series       text primary key check (series in ('tax')),
  last_number  bigint not null default 0 check (last_number >= 0)
);

comment on table public.document_counters is
  'Gapless number series (AD-11). `tax` is shared by tax invoices and credit notes; the row is locked while a document is issued.';

insert into public.document_counters (series) values ('tax');

create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('tax_invoice', 'credit_note', 'pro_forma')),
  number        text not null unique check (number ~ '^(INV|CN|PF)-[0-9]{6,}$'),
  order_id      uuid not null references public.orders (id),
  payment_id    uuid references public.payments (id),
  issued_at     timestamptz not null default now(),
  vat_rate_bp   int not null check (vat_rate_bp between 0 and 10000),
  supplier      jsonb not null,
  buyer         jsonb not null,
  lines         jsonb not null check (jsonb_typeof(lines) = 'array'),
  gross_cents   int not null,
  vat_cents     int not null
);

comment on table public.documents is
  'Issued documents as immutable snapshots (AD-12, INV-16). Never updated or deleted; a correction is a credit note (E04).';
comment on column public.documents.supplier is '{ legal_name, vat_number, address_lines[] } copied from settings.supplier_details at issue.';
comment on column public.documents.buyer is '{ name, email, address_lines[] | null, vat_number | null, is_vat_vendor } copied from the order at issue.';
comment on column public.documents.lines is
  '[{ description, quantity, unit_gross_cents, gross_cents, vat_cents, vat_rate_bp }]: one per order line, each the sum of its tickets (AD-13).';

-- One tax invoice per payment (E02-REQ-35)
create unique index documents_invoice_per_payment on public.documents (payment_id) where kind = 'tax_invoice';
create index documents_order_idx on public.documents (order_id);

create table public.document_renders (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null unique references public.documents (id),
  status        text not null check (status in ('stored', 'refused')),
  storage_path  text unique,
  size_bytes    int check (size_bytes > 0),
  missing       text[] not null default '{}',
  recorded_at   timestamptz not null default now(),
  constraint document_renders_shape check (
    (status = 'stored' and storage_path is not null and size_bytes is not null)
    or (status = 'refused' and storage_path is null and size_bytes is null)
  )
);

comment on table public.document_renders is
  'Outcome of the PDF render job per document, written once (AD-12): stored path and size, or the missing SA tax fields.';

alter table public.orders
  add column billing_address   jsonb,
  add column buyer_vat_number  text check (buyer_vat_number ~ '^4[0-9]{9}$');

comment on column public.orders.billing_address is
  '{ line1, line2?, city, postal_code }: required at checkout when the order total is above R5,000 (E02-REQ-40).';
comment on column public.orders.buyer_vat_number is 'The buyer''s SA VAT number, when they gave one (E02-REQ-41).';

alter table public.document_counters enable row level security;
alter table public.documents enable row level security;
alter table public.document_renders enable row level security;

create trigger documents_audit_manual_edit
  after insert on public.documents
  for each row execute function public.audit_manual_edit();

create trigger document_renders_audit_manual_edit
  after insert or update or delete on public.document_renders
  for each row execute function public.audit_manual_edit();

-- ---------------------------------------------------------------------------
-- Issued documents never change (INV-16, E02-REQ-38): refused for every role,
-- the table owner and service_role included.
-- ---------------------------------------------------------------------------
create function public.documents_immutable()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'DOCUMENT_IMMUTABLE';
end $$;

create trigger documents_no_update_delete
  before update or delete on public.documents
  for each row execute function public.documents_immutable();

create trigger documents_no_truncate
  before truncate on public.documents
  for each statement execute function public.documents_immutable();

-- ---------------------------------------------------------------------------
-- can_read_document: the buyer's linked account, finance and the event team.
-- No session, or someone else's document → false.
-- ---------------------------------------------------------------------------
create function public.can_read_document(p_document_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('finance')
      or public.has_role('event_team')
      or exists (
        select 1
          from public.documents doc
          join public.orders o on o.id = doc.order_id
          join public.delegates d on d.user_id = auth.uid()
         where doc.id = p_document_id
           and (o.buyer_delegate_id = d.id or o.buyer_email = d.email)
      )
$$;

create policy "people read documents they may see" on public.documents
  for select to authenticated
  using ((select public.can_read_document(id)));

create policy "people read renders of documents they may see" on public.document_renders
  for select to authenticated
  using ((select public.can_read_document(document_id)));

-- ---------------------------------------------------------------------------
-- Private bucket for the stored PDFs. The read policy mirrors the document
-- policy (AD-12), so a signed-in reader can ask Storage for a short-lived
-- signed URL and nobody else can.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create policy "people read stored documents they may see" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and exists (
      select 1
        from public.document_renders r
       where r.storage_path = storage.objects.name
         and public.can_read_document(r.document_id)
    )
  );

-- ---------------------------------------------------------------------------
-- issue_tax_invoice: called only by apply_payment, inside its transaction.
-- Takes the next number of the `tax` series and writes the snapshot. A
-- missing supplier setting never fails the payment: the snapshot is written
-- as it is and the render job refuses it (E02-REQ-43, 44).
-- ---------------------------------------------------------------------------
create function public.issue_tax_invoice(p_order_id uuid, p_payment_id uuid, p_vat_rate_bp int, p_job text)
returns uuid
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_order     public.orders;
  v_n         bigint;
  v_supplier  jsonb;
  v_address   jsonb;
  v_lines     jsonb;
  v_gross     int;
  v_vat       int;
  v_id        uuid;
begin
  select * into v_order from public.orders where id = p_order_id;

  -- The row lock is held until the payment commits or rolls back (AD-11)
  update public.document_counters set last_number = last_number + 1
   where series = 'tax'
  returning last_number into v_n;

  select s.value into v_supplier from public.settings s where s.key = 'supplier_details';
  v_supplier := coalesce(v_supplier, '{}'::jsonb);
  v_address := case
    when jsonb_typeof(v_supplier -> 'address_lines') = 'array' then v_supplier -> 'address_lines'
    when nullif(btrim(coalesce(v_supplier ->> 'address', '')), '') is not null
      then to_jsonb(regexp_split_to_array(btrim(v_supplier ->> 'address'), '\s*\n\s*'))
    else '[]'::jsonb
  end;

  -- One invoice line per order line; its totals are the sum of its tickets (AD-13)
  select coalesce(jsonb_agg(x.line order by x.created_at, x.id), '[]'::jsonb),
         coalesce(sum(x.gross), 0)::int, coalesce(sum(x.vat), 0)::int
    into v_lines, v_gross, v_vat
    from (
      select l.id, l.created_at, sum(t.gross_cents) as gross, sum(t.vat_cents) as vat,
             jsonb_build_object(
               'description', tt.name || ' — ' || e.title,
               'quantity', count(t.id)::int,
               'unit_gross_cents', l.unit_price_cents,
               'gross_cents', sum(t.gross_cents)::int,
               'vat_cents', sum(t.vat_cents)::int,
               'vat_rate_bp', p_vat_rate_bp) as line
        from public.order_lines l
        join public.ticket_types tt on tt.id = l.ticket_type_id
        join public.events e on e.id = tt.event_id
        join public.tickets t on t.order_line_id = l.id and t.voided_at is null
       where l.order_id = p_order_id
       group by l.id, l.created_at, l.unit_price_cents, tt.name, e.title
    ) x;

  insert into public.documents (kind, number, order_id, payment_id, vat_rate_bp, supplier, buyer, lines, gross_cents, vat_cents)
  values (
    'tax_invoice',
    -- At least six digits; lpad alone would cut a longer number short
    'INV-' || lpad(v_n::text, greatest(6, length(v_n::text)), '0'),
    p_order_id,
    p_payment_id,
    p_vat_rate_bp,
    jsonb_build_object(
      'legal_name', nullif(btrim(coalesce(v_supplier ->> 'legal_name', '')), ''),
      'vat_number', nullif(btrim(coalesce(v_supplier ->> 'vat_number', '')), ''),
      'address_lines', v_address),
    jsonb_build_object(
      'name', v_order.buyer_name,
      'email', v_order.buyer_email,
      'address_lines', case when v_order.billing_address is null then null else (
        select jsonb_agg(v order by n)
          from unnest(array[
            v_order.billing_address ->> 'line1',
            v_order.billing_address ->> 'line2',
            concat_ws(' ', v_order.billing_address ->> 'city', v_order.billing_address ->> 'postal_code')
          ]) with ordinality as a(v, n)
         where nullif(btrim(coalesce(v, '')), '') is not null) end,
      'vat_number', v_order.buyer_vat_number,
      'is_vat_vendor', v_order.buyer_vat_number is not null),
    v_lines, v_gross, v_vat)
  returning id into v_id;

  perform public.write_audit('issue_tax_invoice', 'documents', v_id::text,
    array['kind', 'number', 'order_id', 'payment_id', 'issued_at', 'vat_rate_bp', 'supplier', 'buyer', 'lines', 'gross_cents', 'vat_cents'],
    p_job);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- apply_payment (AD-9): as in 20261216010000_e02_payments.sql, and now issues
-- the tax invoice before it stores its result (E02-REQ-35).
-- ---------------------------------------------------------------------------
create or replace function public.apply_payment(
  p_order_id      uuid,
  p_method        text,
  p_source_ref    text,
  p_amount_cents  int,
  p_fee_cents     int,
  p_notice_id     uuid default null
) returns jsonb
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_job        text := case when p_method = 'payfast' then 'payfast-itn' else 'eft' end;
  v_ref        text := btrim(coalesce(p_source_ref, ''));
  v_order      public.orders;
  v_existing   jsonb;
  v_payment    uuid;
  v_bp         int;
  v_seat       record;
  v_ticket     uuid;
  v_ticket_ids jsonb := '[]'::jsonb;
  v_outbox     uuid;
  v_ev         public.events;
  v_invoice    uuid;
  v_result     jsonb;
begin
  if p_method is null or p_method not in ('payfast', 'eft') or v_ref = ''
     or p_amount_cents is null or p_amount_cents < 0 or coalesce(p_fee_cents, 0) < 0 then
    raise exception 'INVALID_PAYMENT';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;

  -- Idempotency (AD-9, AD-10): a repeat changes nothing
  select p.result into v_existing from public.payments p where p.method = p_method and p.source_ref = v_ref;
  if v_existing is not null then
    return v_existing;
  end if;

  if v_order.id is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  -- Story 4 adds on_hold (no capacity after expiry) and second-payment alerts
  if v_order.status not in ('pending', 'expired') then
    raise exception 'ORDER_NOT_PAYABLE';
  end if;
  if p_amount_cents <> v_order.amount_cents then
    raise exception 'AMOUNT_MISMATCH';
  end if;
  if v_order.buyer_email is null then
    raise exception 'ORDER_NOT_PAYABLE';
  end if;

  insert into public.payments (order_id, method, source_ref, amount_cents, fee_cents, notice_id, result)
  values (v_order.id, p_method, v_ref, p_amount_cents, coalesce(p_fee_cents, 0), p_notice_id, '{}'::jsonb)
  returning id into v_payment;

  update public.orders
     set status = 'paid',
         paid_at = now(),
         pf_payment_id = case when p_method = 'payfast' then v_ref else pf_payment_id end
   where id = v_order.id;
  perform public.write_audit('apply_payment', 'orders', v_order.id::text,
    case when p_method = 'payfast' then array['status', 'paid_at', 'pf_payment_id'] else array['status', 'paid_at'] end,
    v_job);

  perform public.release_order_holds(v_order.id, 'apply_payment', v_job);

  -- One ticket per seat, naming the seat's delegate (AD-13: own gross and VAT)
  v_bp := public.vat_rate_bp(now());
  for v_seat in
    select l.id as line_id, l.ticket_type_id, l.unit_price_cents, s.seat_no,
           od.delegate_id,
           -- A seat nobody was named for (an order from before E02) emails the buyer
           coalesce(d.email, v_order.buyer_email) as email,
           d.first_name, d.last_name, tt.name as type_name, tt.event_id
      from public.order_lines l
      join public.ticket_types tt on tt.id = l.ticket_type_id
      cross join lateral generate_series(1, l.quantity) as s(seat_no)
      left join public.order_delegates od on od.order_line_id = l.id and od.seat_no = s.seat_no
      left join public.delegates d on d.id = od.delegate_id
     where l.order_id = v_order.id
     order by l.created_at, l.id, s.seat_no
  loop
    insert into public.tickets (order_id, order_line_id, ticket_type_id, delegate_id, gross_cents, vat_cents)
    values (v_order.id, v_seat.line_id, v_seat.ticket_type_id, v_seat.delegate_id,
            v_seat.unit_price_cents, public.vat_of(v_seat.unit_price_cents, v_bp))
    returning id into v_ticket;
    perform public.write_audit('apply_payment', 'tickets', v_ticket::text,
      array['id', 'order_id', 'order_line_id', 'ticket_type_id', 'delegate_id', 'gross_cents', 'vat_cents', 'created_at'], v_job);
    v_ticket_ids := v_ticket_ids || to_jsonb(v_ticket);

    -- One ticket email per named delegate, else the buyer (AD-14)
    if v_seat.email is not null then
      select * into v_ev from public.events e where e.id = v_seat.event_id;
      insert into public.email_outbox (template, recipient, data, order_id)
      values (
        'delegate-ticket',
        v_seat.email,
        jsonb_build_object(
          'delegate', jsonb_build_object('first_name', v_seat.first_name, 'last_name', v_seat.last_name),
          'event', jsonb_build_object('title', v_ev.title, 'starts_at', v_ev.starts_at, 'venue', v_ev.venue, 'city', v_ev.city),
          'ticket_type', jsonb_build_object('name', v_seat.type_name),
          'ticket', jsonb_build_object('id', v_ticket),
          'order', jsonb_build_object('id', v_order.id)
        ),
        v_order.id
      )
      returning id into v_outbox;
      perform public.write_audit('apply_payment', 'email_outbox', v_outbox::text,
        array['template', 'recipient', 'data', 'order_id', 'status'], v_job);
    end if;
  end loop;

  -- The tax invoice, in this transaction, at the rate the tickets used (AD-9, AD-11, AD-13)
  v_invoice := public.issue_tax_invoice(v_order.id, v_payment, v_bp, v_job);

  v_result := jsonb_build_object(
    'order_id', v_order.id,
    'payment_id', v_payment,
    'status', 'paid',
    'ticket_ids', v_ticket_ids,
    'invoice_id', v_invoice);
  update public.payments set result = v_result where id = v_payment;
  perform public.write_audit('apply_payment', 'payments', v_payment::text,
    array['order_id', 'method', 'source_ref', 'amount_cents', 'fee_cents', 'notice_id', 'result', 'confirmed_at'], v_job);

  return v_result;
end $$;

-- ---------------------------------------------------------------------------
-- submit_checkout_details: as in 20261216020000_e02_consent.sql, and now takes
-- the buyer's billing details.
--   buyer: { first_name, last_name, email, phone?,
--            billing_address?: { line1, line2?, city, postal_code }, vat_number? }
-- The address is required when the order total is above R5,000 including VAT
-- (E02-REQ-40); a VAT number is optional (E02-REQ-41).
-- ---------------------------------------------------------------------------
create or replace function public.submit_checkout_details(
  p_order_id   uuid,
  p_buyer      jsonb,
  p_delegates  jsonb,
  p_consent    jsonb
) returns jsonb
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  c_email_re   constant text := '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$';
  c_phone_re   constant text := '^[0-9 +()-]{6,30}$';
  c_full_details_above constant int := 500000; -- R5,000 including VAT
  v_order      public.orders;
  v_first      text;
  v_last       text;
  v_email      text;
  v_phone      text;
  v_addr_in    jsonb;
  v_addr       jsonb;
  v_line1      text;
  v_line2      text;
  v_city       text;
  v_postal     text;
  v_vat_no     text;
  v_given      boolean;
  v_version    text;
  v_d          jsonb;
  v_line       public.order_lines;
  v_buyer_id   uuid;
  v_del_id     uuid;
  v_seat       int;
  v_consent    uuid;
  v_key        text;
  v_event      text;
  v_out_lines  jsonb := '[]'::jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'ORDER_NOT_FOUND';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'ORDER_NOT_PENDING';
  end if;
  if v_order.hold_expires_at is null or v_order.hold_expires_at <= now() then
    raise exception 'HOLD_EXPIRED';
  end if;

  -- Buyer
  if p_buyer is null or jsonb_typeof(p_buyer) <> 'object' then
    raise exception 'INVALID_CHECKOUT_DETAILS';
  end if;
  v_first := btrim(coalesce(p_buyer ->> 'first_name', ''));
  v_last := btrim(coalesce(p_buyer ->> 'last_name', ''));
  v_email := lower(btrim(coalesce(p_buyer ->> 'email', '')));
  v_phone := nullif(btrim(coalesce(p_buyer ->> 'phone', '')), '');
  if length(v_first) not between 1 and 100 or length(v_last) not between 1 and 100
     or length(v_email) > 200 or v_email !~ c_email_re
     or (v_phone is not null and v_phone !~ c_phone_re) then
    raise exception 'INVALID_CHECKOUT_DETAILS';
  end if;

  -- Billing details for the tax invoice
  v_addr_in := p_buyer -> 'billing_address';
  if v_addr_in is not null and jsonb_typeof(v_addr_in) <> 'null' then
    if jsonb_typeof(v_addr_in) <> 'object' then
      raise exception 'INVALID_BILLING_DETAILS';
    end if;
    v_line1 := btrim(coalesce(v_addr_in ->> 'line1', ''));
    v_line2 := nullif(btrim(coalesce(v_addr_in ->> 'line2', '')), '');
    v_city := btrim(coalesce(v_addr_in ->> 'city', ''));
    v_postal := btrim(coalesce(v_addr_in ->> 'postal_code', ''));
    if length(v_line1) not between 1 and 120 or length(coalesce(v_line2, '')) > 120
       or length(v_city) not between 1 and 80 or v_postal !~ '^[A-Za-z0-9 -]{3,12}$' then
      raise exception 'INVALID_BILLING_DETAILS';
    end if;
    v_addr := jsonb_strip_nulls(jsonb_build_object('line1', v_line1, 'line2', v_line2, 'city', v_city, 'postal_code', v_postal));
  end if;
  v_vat_no := nullif(regexp_replace(coalesce(p_buyer ->> 'vat_number', ''), '\s', '', 'g'), '');
  if v_vat_no is not null and v_vat_no !~ '^4[0-9]{9}$' then
    raise exception 'INVALID_BILLING_DETAILS';
  end if;
  if v_order.amount_cents > c_full_details_above and v_addr is null then
    raise exception 'BILLING_ADDRESS_REQUIRED';
  end if;

  -- Consent
  if p_consent is null or jsonb_typeof(p_consent) <> 'object'
     or jsonb_typeof(p_consent -> 'given') is distinct from 'boolean'
     or coalesce(p_consent ->> 'wording_version', '') !~ '^[a-z0-9._-]{1,60}$' then
    raise exception 'INVALID_CHECKOUT_DETAILS';
  end if;
  v_given := (p_consent ->> 'given')::boolean;
  v_version := p_consent ->> 'wording_version';

  -- Delegates
  if p_delegates is null or jsonb_typeof(p_delegates) <> 'array' or jsonb_array_length(p_delegates) = 0 then
    raise exception 'INVALID_CHECKOUT_DETAILS';
  end if;
  for v_d in select e from jsonb_array_elements(p_delegates) as t(e) loop
    if jsonb_typeof(v_d) <> 'object'
       or jsonb_typeof(v_d -> 'ticket_type_id') is distinct from 'number'
       or (v_d ->> 'ticket_type_id') !~ '^[0-9]{1,18}$'
       or length(btrim(coalesce(v_d ->> 'first_name', ''))) not between 1 and 100
       or length(btrim(coalesce(v_d ->> 'last_name', ''))) not between 1 and 100
       or length(lower(btrim(coalesce(v_d ->> 'email', '')))) > 200
       or lower(btrim(coalesce(v_d ->> 'email', ''))) !~ c_email_re then
      raise exception 'INVALID_CHECKOUT_DETAILS';
    end if;
  end loop;

  -- One delegate per seat, per ticket type
  if exists (
    select 1
      from (select l.ticket_type_id, l.quantity from public.order_lines l where l.order_id = v_order.id) l
      full join (
        select (e ->> 'ticket_type_id')::bigint as ticket_type_id, count(*) as n
          from jsonb_array_elements(p_delegates) as t(e)
         group by 1
      ) d on d.ticket_type_id = l.ticket_type_id
     where l.quantity is distinct from d.n
  ) then
    raise exception 'DELEGATE_COUNT';
  end if;

  -- Buyer details on the order (the buyer is a delegate record too, AD-16)
  v_buyer_id := public.find_or_create_delegate(v_email, v_first, v_last, v_phone, 'guest-checkout');
  update public.orders
     set buyer_name = v_first || ' ' || v_last,
         buyer_email = v_email,
         buyer_phone = v_phone,
         buyer_delegate_id = v_buyer_id,
         billing_address = v_addr,
         buyer_vat_number = v_vat_no
   where id = v_order.id;
  perform public.write_audit('submit_checkout_details', 'orders', v_order.id::text,
    array['buyer_name', 'buyer_email', 'buyer_phone', 'buyer_delegate_id', 'billing_address', 'buyer_vat_number'], 'guest-checkout');

  -- Replace the named seats (seat numbers follow the array order per type)
  for v_key in
    delete from public.order_delegates od
     using public.order_lines l
     where l.id = od.order_line_id and l.order_id = v_order.id
    returning od.order_line_id::text || ':' || od.seat_no
  loop
    perform public.write_audit('submit_checkout_details', 'order_delegates', v_key,
      array['order_line_id', 'seat_no', 'delegate_id'], 'guest-checkout');
  end loop;

  for v_line in select * from public.order_lines l where l.order_id = v_order.id order by l.created_at, l.id loop
    v_seat := 0;
    for v_d in
      select e from jsonb_array_elements(p_delegates) with ordinality as t(e, n)
       where (e ->> 'ticket_type_id')::bigint = v_line.ticket_type_id
       order by n
    loop
      v_seat := v_seat + 1;
      v_del_id := public.find_or_create_delegate(v_d ->> 'email', v_d ->> 'first_name', v_d ->> 'last_name', null, 'guest-checkout');
      insert into public.order_delegates (order_line_id, seat_no, delegate_id)
      values (v_line.id, v_seat, v_del_id);
      perform public.write_audit('submit_checkout_details', 'order_delegates', v_line.id::text || ':' || v_seat,
        array['order_line_id', 'seat_no', 'delegate_id'], 'guest-checkout');
    end loop;

    v_out_lines := v_out_lines || jsonb_build_array(jsonb_build_object(
      'name', (select tt.name from public.ticket_types tt where tt.id = v_line.ticket_type_id),
      'quantity', v_line.quantity));
  end loop;

  -- The buyer's consent answer, appended (AD-26)
  insert into public.consents (delegate_id, purpose, status, wording_version, order_id, source)
  values (v_buyer_id, 'event_invitations', case when v_given then 'given' else 'not_given' end, v_version, v_order.id, 'checkout')
  returning id into v_consent;
  perform public.write_audit('submit_checkout_details', 'consents', v_consent::text,
    array['delegate_id', 'purpose', 'status', 'wording_version', 'order_id', 'source'], 'guest-checkout');

  select e.title into v_event
    from public.order_lines l
    join public.ticket_types tt on tt.id = l.ticket_type_id
    join public.events e on e.id = tt.event_id
   where l.order_id = v_order.id
   order by l.created_at, l.id
   limit 1;

  return jsonb_build_object(
    'order_id', v_order.id,
    'amount_cents', v_order.amount_cents,
    'buyer', jsonb_build_object('first_name', v_first, 'last_name', v_last, 'email', v_email),
    'event_title', v_event,
    'lines', v_out_lines);
end $$;

-- ---------------------------------------------------------------------------
-- Render job RPCs (worker/jobs/render-documents.js, service_role only)
-- ---------------------------------------------------------------------------
-- Tax invoices the job has not dealt with yet, oldest first.
create function public.pending_document_renders(p_limit int default 20)
returns setof public.documents
language sql stable security definer
set search_path = ''
as $$
  select d.*
    from public.documents d
   where d.kind = 'tax_invoice'
     and not exists (select 1 from public.document_renders r where r.document_id = d.id)
   order by d.issued_at, d.number
   limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

-- The PDF is in the bucket: record it once and queue the buyer's email with
-- the signed link, in one transaction (E02-REQ-42, 45). Returns true when this
-- call recorded it, false when the document already had a render row.
-- p_link_path is /api/links/documents/<id>?exp=&sig=, signed by the Worker
-- (the database holds no signing secret).
create function public.record_document_stored(
  p_document_id   uuid,
  p_storage_path  text,
  p_size_bytes    int,
  p_link_path     text
) returns boolean
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_doc     public.documents;
  v_render  uuid;
  v_outbox  uuid;
begin
  select * into v_doc from public.documents where id = p_document_id;
  if v_doc.id is null then
    raise exception 'DOCUMENT_NOT_FOUND';
  end if;
  if coalesce(p_storage_path, '') !~ '^[a-z_]+/[A-Za-z0-9-]+\.pdf$'
     or p_size_bytes is null or p_size_bytes <= 0
     or coalesce(p_link_path, '') !~ ('^/api/links/documents/' || v_doc.id::text || '\?exp=[0-9]{1,12}&sig=[A-Za-z0-9_-]{20,100}$') then
    raise exception 'INVALID_DOCUMENT_RENDER';
  end if;

  insert into public.document_renders (document_id, status, storage_path, size_bytes)
  values (v_doc.id, 'stored', p_storage_path, p_size_bytes)
  on conflict (document_id) do nothing
  returning id into v_render;
  if v_render is null then
    return false;
  end if;
  perform public.write_audit('record_document_stored', 'document_renders', v_render::text,
    array['document_id', 'status', 'storage_path', 'size_bytes'], 'document-render');

  if nullif(v_doc.buyer ->> 'email', '') is not null then
    insert into public.email_outbox (template, recipient, data, order_id, dedupe_key)
    values (
      'tax-invoice',
      v_doc.buyer ->> 'email',
      jsonb_build_object(
        'buyer', jsonb_build_object('name', v_doc.buyer ->> 'name'),
        'invoice', jsonb_build_object('id', v_doc.id, 'number', v_doc.number, 'gross_cents', v_doc.gross_cents,
                                      'issued_at', v_doc.issued_at, 'size_bytes', p_size_bytes),
        'order', jsonb_build_object('id', v_doc.order_id),
        'link_path', p_link_path),
      v_doc.order_id,
      'tax-invoice:' || v_doc.id::text)
    on conflict (dedupe_key) do nothing
    returning id into v_outbox;
    if v_outbox is not null then
      perform public.write_audit('record_document_stored', 'email_outbox', v_outbox::text,
        array['template', 'recipient', 'data', 'order_id', 'dedupe_key', 'status'], 'document-render');
    end if;
  end if;
  return true;
end $$;

-- The snapshot lacks a required SA tax field: no PDF, and the console warns
-- (E02-REQ-43, 44). Returns false when the document already had a render row.
create function public.record_document_refused(p_document_id uuid, p_missing text[])
returns boolean
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_render uuid;
begin
  if not exists (select 1 from public.documents d where d.id = p_document_id) then
    raise exception 'DOCUMENT_NOT_FOUND';
  end if;
  if coalesce(cardinality(p_missing), 0) = 0 then
    raise exception 'INVALID_DOCUMENT_RENDER';
  end if;
  insert into public.document_renders (document_id, status, missing)
  values (p_document_id, 'refused', p_missing)
  on conflict (document_id) do nothing
  returning id into v_render;
  if v_render is null then
    return false;
  end if;
  perform public.write_audit('record_document_refused', 'document_renders', v_render::text,
    array['document_id', 'status', 'missing'], 'document-render');
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- admin_ops_status: outbox_status() plus the invoices the render job refused
-- (numbers only, no personal data), for the console warning.
-- ---------------------------------------------------------------------------
create or replace function public.admin_ops_status()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'FORBIDDEN';
  end if;
  return public.outbox_status() || jsonb_build_object(
    'refused_invoices', (
      select coalesce(jsonb_agg(x.number order by x.number), '[]'::jsonb)
        from (
          select d.number
            from public.document_renders r
            join public.documents d on d.id = r.document_id
           where r.status = 'refused'
           order by d.number
           limit 50
        ) x));
end $$;

-- ---------------------------------------------------------------------------
-- Grants (AD-8, AD-27)
-- ---------------------------------------------------------------------------
revoke all on table public.document_counters, public.documents, public.document_renders
  from public, anon, authenticated, service_role;
grant select on table public.documents, public.document_renders to authenticated, service_role;
grant select on table public.document_counters to service_role;

revoke execute on function public.documents_immutable() from public, anon, authenticated, service_role;
revoke execute on function public.issue_tax_invoice(uuid, uuid, int, text) from public, anon, authenticated, service_role;

revoke execute on function public.can_read_document(uuid) from public, anon;
grant execute on function public.can_read_document(uuid) to authenticated, service_role;

revoke execute on function public.pending_document_renders(int) from public, anon, authenticated;
grant execute on function public.pending_document_renders(int) to service_role;

revoke execute on function public.record_document_stored(uuid, text, int, text) from public, anon, authenticated;
grant execute on function public.record_document_stored(uuid, text, int, text) to service_role;

revoke execute on function public.record_document_refused(uuid, text[]) from public, anon, authenticated;
grant execute on function public.record_document_refused(uuid, text[]) to service_role;

-- Restated for the replaced functions (create or replace keeps grants; AD-27 asks for them in view)
revoke execute on function public.apply_payment(uuid, text, text, int, int, uuid) from public, anon, authenticated;
grant execute on function public.apply_payment(uuid, text, text, int, int, uuid) to service_role;

revoke execute on function public.submit_checkout_details(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.submit_checkout_details(uuid, jsonb, jsonb, jsonb) to service_role;

revoke execute on function public.admin_ops_status() from public, anon;
grant execute on function public.admin_ops_status() to authenticated;
