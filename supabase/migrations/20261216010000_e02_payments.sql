-- ============================================================================
-- E02 payments: notices stored before they are trusted, one payment path
-- (INV-2, INV-7, INV-11, INV-17; AD-9, AD-10, AD-13, AD-14, AD-20, AD-27;
-- E02-REQ-19..26, OKR-1, OKR-8)
--
-- * payment_notices: every PayFast ITN as received (raw body, source IP,
--   time), inserted before any check (AD-10). No unique key: a retry is
--   always stored. The handler records the five check results and the
--   outcome on the row. Notices write no audit rows (the row is its own
--   record).
-- * payments: one row per applied payment, unique on (method, source_ref);
--   `result` is the jsonb apply_payment returned, replayed on a repeat.
-- * apply_payment(): the only way an order becomes paid (AD-9). In one
--   transaction: payment row, order paid, holds released, one ticket per
--   named seat with its gross and VAT cents, one `delegate-ticket` outbox row
--   per ticket. Idempotent on (method, source_ref). Replaces complete_order.
-- * email_outbox.dedupe_key + raise_finance_alert(): one `finance-alert`
--   email per (kind, ref), however often PayFast retries.
-- * OKR views: checkout_completion_by_event (OKR-1), payfast_fee_share
--   (OKR-8); server-only.
--
-- Error codes: INVALID_PAYMENT, ORDER_NOT_FOUND, ORDER_NOT_PAYABLE,
-- AMOUNT_MISMATCH, NOTICE_NOT_FOUND.
-- Audit actions: apply_payment (job payfast-itn, or eft), raise_finance_alert.
-- Forward-only; checked by supabase/tests/e02_payments_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.payment_notices (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null default 'payfast' check (provider in ('payfast')),
  received_at     timestamptz not null default now(),
  source_ip       text,
  raw_body        text not null,
  order_id        uuid references public.orders (id),
  pf_payment_id   text,
  payment_status  text,
  checks          jsonb,
  outcome         text check (outcome in ('applied', 'rejected', 'ip_rejected', 'check_error', 'bad_request',
                                          'unknown_order', 'not_applicable', 'failed_order', 'ignored')),
  processed_at    timestamptz,
  payment_id      uuid
);

comment on table public.payment_notices is
  'Every PayFast ITN as received, stored before any check (AD-10). Kept 5 years, then the raw body is redacted (story 4).';
comment on column public.payment_notices.checks is
  'Results of the five checks: { signature, merchant, sourceIp, amount, validate }, each pass | fail | error | skipped.';

create index payment_notices_order_idx on public.payment_notices (order_id, received_at);
create index payment_notices_pf_idx on public.payment_notices (pf_payment_id);

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id),
  method        text not null check (method in ('payfast', 'eft')),
  source_ref    text not null check (btrim(source_ref) <> ''),
  amount_cents  int not null check (amount_cents >= 0),
  fee_cents     int not null default 0 check (fee_cents >= 0),
  notice_id     uuid references public.payment_notices (id),
  result        jsonb not null,
  confirmed_at  timestamptz not null default now(),
  constraint payments_method_source_unique unique (method, source_ref)
);

comment on table public.payments is
  'Applied payments (AD-9). fee_cents is PayFast amount_fee as a positive number of cents (OKR-8).';

create index payments_order_idx on public.payments (order_id);

alter table public.payment_notices
  add constraint payment_notices_payment_fk foreign key (payment_id) references public.payments (id);

create trigger payments_audit_manual_edit
  after insert or update or delete on public.payments
  for each row execute function public.audit_manual_edit();

alter table public.email_outbox add column dedupe_key text unique;
comment on column public.email_outbox.dedupe_key is
  'Deterministic key (kind:ref) for alerts: a retried notice never queues a second email.';

alter table public.payment_notices enable row level security;
alter table public.payments enable row level security;

-- ---------------------------------------------------------------------------
-- record_payment_notice: step 1 of the ITN handler. Returns the notice id.
-- ---------------------------------------------------------------------------
create function public.record_payment_notice(p_raw_body text, p_source_ip text)
returns uuid
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id uuid;
begin
  insert into public.payment_notices (raw_body, source_ip)
  values (coalesce(p_raw_body, ''), nullif(btrim(p_source_ip), ''))
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- record_notice_result: the order, the check results and the outcome
-- ---------------------------------------------------------------------------
create function public.record_notice_result(
  p_notice_id       uuid,
  p_order_id        uuid,
  p_pf_payment_id   text,
  p_payment_status  text,
  p_checks          jsonb,
  p_outcome         text,
  p_payment_id      uuid default null
) returns void
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
begin
  update public.payment_notices
     set order_id = p_order_id,
         pf_payment_id = nullif(btrim(p_pf_payment_id), ''),
         payment_status = nullif(btrim(p_payment_status), ''),
         checks = p_checks,
         outcome = p_outcome,
         processed_at = now(),
         payment_id = p_payment_id
   where id = p_notice_id;
  if not found then
    raise exception 'NOTICE_NOT_FOUND';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- raise_finance_alert: queue one `finance-alert` email per (kind, ref).
-- Returns true when this call queued it, false when it was already queued.
-- p_data carries ids only (notice_id, source_ip), never personal data.
-- ---------------------------------------------------------------------------
create function public.raise_finance_alert(p_kind text, p_ref text, p_order_id uuid, p_data jsonb)
returns boolean
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id uuid;
begin
  insert into public.email_outbox (template, recipient, data, order_id, dedupe_key)
  values (
    'finance-alert',
    public.setting('finance_alert_email') #>> '{}',
    jsonb_build_object('kind', p_kind, 'order_id', p_order_id) || coalesce(p_data, '{}'::jsonb),
    p_order_id,
    p_kind || ':' || coalesce(p_ref, '')
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;

  if v_id is null then
    return false;
  end if;
  perform public.write_audit('raise_finance_alert', 'email_outbox', v_id::text,
    array['template', 'recipient', 'data', 'order_id', 'dedupe_key', 'status'], 'payfast-itn');
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- apply_payment (AD-9): the only path from pending (or expired) to paid.
-- A repeat of (method, source_ref) returns the stored result and writes
-- nothing. The actor comes from the session (AD-20), never a parameter.
-- ---------------------------------------------------------------------------
create function public.apply_payment(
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

  -- Story 3 (E02-REQ-35): issue the tax invoice here, same transaction (AD-9, AD-11).

  v_result := jsonb_build_object(
    'order_id', v_order.id,
    'payment_id', v_payment,
    'status', 'paid',
    'ticket_ids', v_ticket_ids,
    'invoice_id', null);
  update public.payments set result = v_result where id = v_payment;
  perform public.write_audit('apply_payment', 'payments', v_payment::text,
    array['order_id', 'method', 'source_ref', 'amount_cents', 'fee_cents', 'notice_id', 'result', 'confirmed_at'], v_job);

  return v_result;
end $$;

-- apply_payment replaces complete_order (AD-9)
drop function public.complete_order(uuid, text);

-- ---------------------------------------------------------------------------
-- OKR views (server-only)
-- ---------------------------------------------------------------------------
-- OKR-1: checkouts started (orders) and paid, per event; an order counts
-- once per event however many lines it has.
create view public.checkout_completion_by_event with (security_invoker = true) as
select tt.event_id,
       count(distinct o.id)::int as started,
       (count(distinct o.id) filter (where o.status = 'paid'))::int as paid,
       round((count(distinct o.id) filter (where o.status = 'paid'))::numeric / nullif(count(distinct o.id), 0), 4) as completion
  from public.orders o
  join public.order_lines l on l.order_id = o.id
  join public.ticket_types tt on tt.id = l.ticket_type_id
 group by tt.event_id;

-- OKR-8: PayFast fees as a share of PayFast takings
create view public.payfast_fee_share with (security_invoker = true) as
select coalesce(sum(p.fee_cents), 0)::bigint as fee_cents,
       coalesce(sum(p.amount_cents), 0)::bigint as amount_cents,
       round(sum(p.fee_cents)::numeric / nullif(sum(p.amount_cents), 0), 4) as share
  from public.payments p
 where p.method = 'payfast';

-- ---------------------------------------------------------------------------
-- Policies: finance and the event team read payments; notices (raw bodies
-- with personal data) are server-only.
-- ---------------------------------------------------------------------------
create policy "finance and event team read payments" on public.payments
  for select to authenticated
  using ((select public.has_role('finance')) or (select public.has_role('event_team')));

-- ---------------------------------------------------------------------------
-- Grants (AD-8, AD-27)
-- ---------------------------------------------------------------------------
revoke all on table public.payments, public.payment_notices from public, anon, authenticated, service_role;
grant select on table public.payments to authenticated, service_role;
grant select on table public.payment_notices to service_role;

revoke all on table public.checkout_completion_by_event, public.payfast_fee_share from public, anon, authenticated, service_role;
grant select on table public.checkout_completion_by_event, public.payfast_fee_share to service_role;

revoke execute on function public.record_payment_notice(text, text) from public, anon, authenticated;
grant execute on function public.record_payment_notice(text, text) to service_role;

revoke execute on function public.record_notice_result(uuid, uuid, text, text, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.record_notice_result(uuid, uuid, text, text, jsonb, text, uuid) to service_role;

revoke execute on function public.raise_finance_alert(text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.raise_finance_alert(text, text, uuid, jsonb) to service_role;

revoke execute on function public.apply_payment(uuid, text, text, int, int, uuid) from public, anon, authenticated;
grant execute on function public.apply_payment(uuid, text, text, int, int, uuid) to service_role;
