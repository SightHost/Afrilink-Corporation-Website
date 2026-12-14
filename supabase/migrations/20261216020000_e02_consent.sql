-- ============================================================================
-- E02 consent capture and the checkout pay step (INV-7, INV-10, INV-11;
-- AD-16, AD-20, AD-26, AD-27; E02-REQ-10, 11, 14, 15)
--
-- * consents: append-only (AD-26). One row per answer: delegate, purpose,
--   given / not_given (withdrawn arrives with E07), the wording version shown
--   and the time. The current state is the latest row per delegate and
--   purpose. Checkout records the buyer's answer only.
-- * submit_checkout_details(): the pay step. Validates buyer, delegates and
--   consent, finds or creates every delegate by email (AD-16), fills the
--   order's buyer fields, replaces the order's named seats and appends one
--   consent row. A repeat call (back from a PayFast cancel while the hold
--   lives) replaces buyer and delegates and appends another consent row.
--   It lives here, after the table it writes, so every migration applies in
--   timestamp order with no forward reference.
--
-- Error codes: ORDER_NOT_FOUND, ORDER_NOT_PENDING, HOLD_EXPIRED,
-- INVALID_CHECKOUT_DETAILS, DELEGATE_COUNT, CONSENTS_APPEND_ONLY.
-- Audit actions: submit_checkout_details (job guest-checkout),
-- create_delegate, link_delegate.
-- Forward-only; checked by supabase/tests/e02_checkout_test.sql (pgTAP).
-- ============================================================================

create table public.consents (
  id               uuid primary key default gen_random_uuid(),
  delegate_id      uuid not null references public.delegates (id),
  purpose          text not null check (purpose in ('event_invitations')),
  status           text not null check (status in ('given', 'not_given', 'withdrawn')),
  wording_version  text not null check (wording_version ~ '^[a-z0-9._-]{1,60}$'),
  order_id         uuid references public.orders (id),
  source           text not null check (source in ('checkout')),
  recorded_at      timestamptz not null default now()
);

comment on table public.consents is
  'Append-only consent answers (AD-26, INV-10). The latest row per delegate and purpose is the current state.';

create index consents_delegate_purpose_idx on public.consents (delegate_id, purpose, recorded_at);

alter table public.consents enable row level security;

create function public.consents_append_only()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'CONSENTS_APPEND_ONLY';
end $$;

create trigger consents_no_update_delete
  before update or delete on public.consents
  for each row execute function public.consents_append_only();

create trigger consents_no_truncate
  before truncate on public.consents
  for each statement execute function public.consents_append_only();

create policy "event team reads consents" on public.consents
  for select to authenticated
  using ((select public.has_role('event_team')));

revoke all on table public.consents from public, anon, authenticated, service_role;
grant select on table public.consents to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- submit_checkout_details(order, buyer, delegates, consent)
--   buyer:     { first_name, last_name, email, phone? }
--   delegates: [{ ticket_type_id, first_name, last_name, email }, ...]
--   consent:   { given: boolean, wording_version }
-- ---------------------------------------------------------------------------
create function public.submit_checkout_details(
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
  v_order      public.orders;
  v_first      text;
  v_last       text;
  v_email      text;
  v_phone      text;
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
         buyer_delegate_id = v_buyer_id
   where id = v_order.id;
  perform public.write_audit('submit_checkout_details', 'orders', v_order.id::text,
    array['buyer_name', 'buyer_email', 'buyer_phone', 'buyer_delegate_id'], 'guest-checkout');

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
-- Grants (AD-27): guest checkout is server-only (after Turnstile)
-- ---------------------------------------------------------------------------
revoke execute on function public.submit_checkout_details(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.submit_checkout_details(uuid, jsonb, jsonb, jsonb) to service_role;

revoke execute on function public.consents_append_only() from public, anon, authenticated, service_role;
