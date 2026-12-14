-- ============================================================================
-- E02 orders: price windows, order lines, seat holds, named delegates
-- (INV-2, INV-7, INV-13, INV-15, INV-17; AD-8, AD-13, AD-16, AD-19, AD-20,
-- AD-27; E02-REQ-02..07, 09..11, 22, 24, 29)
--
-- * settings: business settings as jsonb (OQ-11 order limit, hold minutes,
--   finance alert address, supplier details placeholders). setting(key).
-- * tax_rates: effective-dated VAT rate in basis points (AD-13);
--   vat_rate_bp(at). VAT per ticket = round(gross * bp / (10000 + bp)).
-- * ticket_types gain sales_start_at and an early-bird price window;
--   price_now(type, at) picks the price. The stored `sold` counter is dropped
--   (AD-19): availability is capacity - non-void tickets - live seat holds
--   (available_seats(type), and the ticket_availability view per type).
-- * orders: buyer fields are filled at the pay step (nullable until then),
--   hold_expires_at, buyer_delegate_id; quantity is no longer capped at 10
--   in the table (the limit is the `individual_order_limit` setting).
-- * order_lines, seat_holds (one per line), order_delegates (one named
--   delegate per seat). tickets gain order_line_id, ticket_type_id and their
--   own gross and VAT cents (AD-13).
-- * find_or_create_delegate(): one delegate per lower-cased email (AD-16),
--   linked to a confirmed account with that email. It replaces the
--   orders_sync_buyer_delegate trigger: the buyer's delegate now exists from
--   the pay step, so can_see_ticket's buyer clause keeps working.
-- * create_checkout_order(lines, replaces): holds seats for card checkout,
--   releasing the buyer's replaced pending order first
--   (`card_hold_minutes`). submit_checkout_details() lives in
--   20261216020000_e02_consent.sql, after the consents table it writes.
-- * expire_unpaid_orders / fail_order release holds. create_order is
--   dropped here; complete_order is dropped in the payments migration
--   (apply_payment replaces it, AD-9).
--
-- Error codes: INVALID_LINES, ORDER_LIMIT, TICKET_TYPE_NOT_FOUND,
-- EVENT_NOT_AVAILABLE, MIXED_EVENTS, SALES_NOT_OPEN, SALES_CLOSED, SOLD_OUT,
-- NO_TAX_RATE, SETTING_MISSING.
-- Audit actions: create_checkout_order (job guest-checkout), fail_order
-- (payfast-itn), expire_unpaid_orders, create_delegate / link_delegate.
-- Backfill (session app.via_fn on, no audit rows, as E01 did): one line per
-- existing order, holds for live pending orders, ticket amounts at 15% VAT,
-- buyer delegates. UUIDs never change.
-- Forward-only; checked by supabase/tests/e02_checkout_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Settings and VAT rates
-- ---------------------------------------------------------------------------
create table public.settings (
  key          text primary key,
  value        jsonb not null,
  description  text not null,
  updated_at   timestamptz not null default now()
);

comment on table public.settings is
  'Business settings (spine conventions: business settings live in the database). Descriptions starting "PLACEHOLDER:" must be replaced before sales open.';

insert into public.settings (key, value, description) values
  ('individual_order_limit', '10'::jsonb,
   'Most tickets one individual (card) order may hold (OQ-11, default 10).'),
  ('card_hold_minutes', '30'::jsonb,
   'Minutes a card checkout holds its seats before the order expires (AD-19).'),
  ('finance_alert_email', '"finance-alerts@example.invalid"'::jsonb,
   'PLACEHOLDER: the Afrilink finance mailbox that receives PayFast notice alerts.'),
  ('supplier_details',
   '{"legal_name": "PLACEHOLDER (OQ-6) Afrilink legal name", "vat_number": "PLACEHOLDER-OQ-6", "address": "PLACEHOLDER (OQ-6) registered address"}'::jsonb,
   'PLACEHOLDER: supplier legal name, VAT number and address printed on tax invoices (OQ-6, story 3).');

create table public.tax_rates (
  id              bigint generated always as identity primary key,
  rate_bp         int not null check (rate_bp between 0 and 10000),
  effective_from  timestamptz not null unique
);

comment on table public.tax_rates is
  'VAT rate in basis points from effective_from (AD-13). The latest row at or before a time applies.';

insert into public.tax_rates (rate_bp, effective_from) values (1500, '2018-04-01 00:00:00+02');

alter table public.settings enable row level security;
alter table public.tax_rates enable row level security;

revoke all on table public.settings from public, anon, authenticated, service_role;
revoke all on table public.tax_rates from public, anon, authenticated, service_role;
grant select on table public.settings to service_role;
grant select on table public.tax_rates to service_role;

-- setting(key): internal helper; a missing key is a deployment error
create function public.setting(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_value jsonb;
begin
  select s.value into v_value from public.settings s where s.key = p_key;
  if not found then
    raise exception 'SETTING_MISSING';
  end if;
  return v_value;
end $$;

-- vat_rate_bp(at): the rate in force at `at`
create function public.vat_rate_bp(p_at timestamptz)
returns int
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_bp int;
begin
  select r.rate_bp into v_bp
    from public.tax_rates r
   where r.effective_from <= p_at
   order by r.effective_from desc
   limit 1;
  if v_bp is null then
    raise exception 'NO_TAX_RATE';
  end if;
  return v_bp;
end $$;

-- vat_of(gross, bp): VAT inside a VAT-inclusive amount, rounded half up (AD-13)
create function public.vat_of(p_gross_cents int, p_rate_bp int)
returns int
language sql immutable security definer
set search_path = ''
as $$
  select round(p_gross_cents::numeric * p_rate_bp / (10000 + p_rate_bp))::int
$$;

-- ---------------------------------------------------------------------------
-- Ticket types: sales start and early-bird window
-- ---------------------------------------------------------------------------
alter table public.ticket_types
  add column sales_start_at          timestamptz,
  add column early_bird_price_cents  int,
  add column early_bird_ends_at      timestamptz,
  add constraint ticket_types_early_bird_price_check
    check (early_bird_price_cents is null or (early_bird_price_cents >= 500 and early_bird_price_cents <= price_cents)),
  add constraint ticket_types_early_bird_pair_check
    check ((early_bird_price_cents is null) = (early_bird_ends_at is null));

comment on column public.ticket_types.sales_start_at is 'Sales open at this time; null = open now. Sales close at coalesce(sales_end_at, event starts_at).';
comment on column public.ticket_types.early_bird_price_cents is 'VAT-inclusive early-bird price, charged before early_bird_ends_at.';

-- price_now(type, at): early-bird price inside its window, else the full price
create function public.price_now(p_tt public.ticket_types, p_at timestamptz)
returns int
language sql stable security definer
set search_path = ''
as $$
  select case
           when p_tt.early_bird_price_cents is not null and p_at < p_tt.early_bird_ends_at
             then p_tt.early_bird_price_cents
           else p_tt.price_cents
         end
$$;

-- ---------------------------------------------------------------------------
-- Orders, order lines, seat holds, named delegates
-- ---------------------------------------------------------------------------
alter table public.orders
  alter column buyer_name drop not null,
  alter column buyer_email drop not null,
  alter column ticket_type_id drop not null,
  drop constraint if exists orders_quantity_check;

alter table public.orders
  add constraint orders_quantity_min_check check (quantity >= 1),
  add column hold_expires_at    timestamptz,
  add column buyer_delegate_id  uuid references public.delegates (id);

comment on column public.orders.ticket_type_id is 'Set when the order has one line (always so in the E02 checkout); order_lines is the record.';
comment on column public.orders.buyer_name is 'Filled at the pay step (submit_checkout_details); null while seats are only held.';
comment on column public.orders.hold_expires_at is 'When the seat holds lapse and expire_unpaid_orders() expires the pending order.';

create index orders_pending_hold_idx on public.orders (hold_expires_at) where status = 'pending';

create table public.order_lines (
  id                uuid primary key default gen_random_uuid(),
  order_id          uuid not null references public.orders (id) on delete cascade,
  ticket_type_id    bigint not null references public.ticket_types (id),
  quantity          int not null check (quantity >= 1),
  unit_price_cents  int not null check (unit_price_cents >= 0),
  line_total_cents  int not null check (line_total_cents >= 0),
  early_bird        boolean not null default false,
  created_at        timestamptz not null default now(),
  constraint order_lines_order_type_unique unique (order_id, ticket_type_id)
);

comment on table public.order_lines is 'One row per ticket type in an order, priced when the seats were held (VAT-inclusive cents).';

create index order_lines_ticket_type_idx on public.order_lines (ticket_type_id);

create table public.seat_holds (
  id              uuid primary key default gen_random_uuid(),
  order_line_id   uuid not null unique references public.order_lines (id) on delete cascade,
  ticket_type_id  bigint not null references public.ticket_types (id),
  quantity        int not null check (quantity >= 1),
  expires_at      timestamptz not null,
  released_at     timestamptz,
  created_at      timestamptz not null default now()
);

comment on table public.seat_holds is 'Seats a pending order line holds until expires_at, unless released (paid, failed, expired) first (AD-19).';

create index seat_holds_live_idx on public.seat_holds (ticket_type_id, expires_at) where released_at is null;

create table public.order_delegates (
  order_line_id  uuid not null references public.order_lines (id) on delete cascade,
  seat_no        int not null check (seat_no >= 1),
  delegate_id    uuid not null references public.delegates (id),
  primary key (order_line_id, seat_no)
);

comment on table public.order_delegates is 'The delegate named for each seat of an order line; apply_payment issues one ticket per row.';

create index order_delegates_delegate_idx on public.order_delegates (delegate_id);

alter table public.tickets
  add column order_line_id   uuid references public.order_lines (id),
  add column ticket_type_id  bigint references public.ticket_types (id),
  add column gross_cents     int check (gross_cents >= 0),
  add column vat_cents       int check (vat_cents >= 0);

comment on column public.tickets.gross_cents is 'VAT-inclusive amount paid for this ticket (AD-13).';
comment on column public.tickets.vat_cents is 'VAT inside gross_cents at the rate in force when the ticket was issued.';

create index tickets_ticket_type_live_idx on public.tickets (ticket_type_id) where voided_at is null;
create index tickets_order_line_idx on public.tickets (order_line_id);

alter table public.order_lines enable row level security;
alter table public.seat_holds enable row level security;
alter table public.order_delegates enable row level security;

-- ---------------------------------------------------------------------------
-- Backfill (one-off, before the not-null constraints and the drops). Session
-- level so it holds whether or not the CLI wraps this file in a transaction.
-- ---------------------------------------------------------------------------
set app.via_fn = 'on';

insert into public.order_lines (order_id, ticket_type_id, quantity, unit_price_cents, line_total_cents, early_bird, created_at)
select o.id, o.ticket_type_id, o.quantity, o.amount_cents / o.quantity, o.amount_cents, false, o.created_at
  from public.orders o
 where o.ticket_type_id is not null;

update public.orders o
   set hold_expires_at = o.created_at + interval '30 minutes'
 where o.hold_expires_at is null;

insert into public.seat_holds (order_line_id, ticket_type_id, quantity, expires_at, created_at)
select l.id, l.ticket_type_id, l.quantity, o.hold_expires_at, o.created_at
  from public.order_lines l
  join public.orders o on o.id = l.order_id
 where o.status = 'pending' and o.hold_expires_at > now();

update public.tickets t
   set order_line_id  = l.id,
       ticket_type_id = l.ticket_type_id,
       gross_cents    = l.unit_price_cents,
       vat_cents      = round(l.unit_price_cents::numeric * 1500 / 11500)::int
  from public.order_lines l
 where l.order_id = t.order_id and t.order_line_id is null;

update public.orders o
   set buyer_delegate_id = d.id
  from public.delegates d
 where d.email = lower(btrim(o.buyer_email)) and o.buyer_delegate_id is null;

reset app.via_fn;

alter table public.tickets
  alter column ticket_type_id set not null,
  alter column gross_cents set not null,
  alter column vat_cents set not null;

-- ---------------------------------------------------------------------------
-- Availability (AD-19): capacity - non-void tickets - live holds, floor 0
-- ---------------------------------------------------------------------------
create function public.available_seats(p_ticket_type_id bigint)
returns int
language sql stable security definer
set search_path = ''
as $$
  select greatest(
           tt.capacity
           - (select count(*) from public.tickets t
               where t.ticket_type_id = tt.id and t.voided_at is null)
           - coalesce((select sum(h.quantity) from public.seat_holds h
                        where h.ticket_type_id = tt.id and h.released_at is null and h.expires_at > now()), 0),
           0)::int
    from public.ticket_types tt
   where tt.id = p_ticket_type_id
$$;

create or replace view public.ticket_availability with (security_invoker = true) as
select tt.id as ticket_type_id,
       public.available_seats(tt.id) as remaining
  from public.ticket_types tt;

-- The view calls a server-only function, so only the server reads it
revoke all on table public.ticket_availability from public, anon, authenticated, service_role;
grant select on table public.ticket_availability to service_role;

-- The stored counter and the functions that kept it go (AD-19)
drop function public.create_order(bigint, int, text, text, text);
alter table public.ticket_types drop column sold;

-- ---------------------------------------------------------------------------
-- find_or_create_delegate: one delegate per lower-cased, trimmed email
-- (AD-16). An existing row is never changed. The delegate is linked to a
-- confirmed account with that email when neither is linked yet. Internal
-- (no grants); E03's assign_delegate reuses it.
-- ---------------------------------------------------------------------------
create function public.find_or_create_delegate(
  p_email  text,
  p_first  text,
  p_last   text,
  p_phone  text,
  p_job    text
) returns uuid
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_id      uuid;
  v_linked  uuid;
begin
  if v_email = '' then
    raise exception 'INVALID_CHECKOUT_DETAILS';
  end if;

  insert into public.delegates (email, first_name, last_name, phone)
  values (v_email, nullif(btrim(p_first), ''), nullif(btrim(p_last), ''), nullif(btrim(p_phone), ''))
  on conflict (email) do nothing
  returning id into v_id;

  if v_id is not null then
    perform public.write_audit('create_delegate', 'delegates', v_id::text,
      array['email', 'first_name', 'last_name', 'phone'], p_job);
  else
    select d.id into v_id from public.delegates d where d.email = v_email;
  end if;

  -- Best-effort, as in E01's triggers: a failed account link (for example a
  -- concurrent link winning delegates.user_id's unique key) never aborts
  -- checkout; the delegate stays unlinked and E01's sign-in trigger links it.
  begin
    update public.delegates d
       set user_id = u.id, linked_at = now(), updated_at = now()
      from (
        select au.id
          from auth.users au
         where lower(btrim(au.email)) = v_email and au.email_confirmed_at is not null
           and not exists (select 1 from public.delegates d2 where d2.user_id = au.id)
         order by au.created_at
         limit 1
      ) u
     where d.id = v_id and d.user_id is null
    returning d.id into v_linked;
    if v_linked is not null then
      perform public.write_audit('link_delegate', 'delegates', v_linked::text, array['user_id', 'linked_at'], p_job);
    end if;
  exception when others then
    raise warning 'DELEGATE_LINK_FAILED: %', sqlstate;
  end;

  return v_id;
end $$;

-- The buyer's delegate is created at the pay step now (find_or_create_delegate)
drop trigger orders_sync_buyer_delegate on public.orders;
drop function public.sync_buyer_delegate();

-- ---------------------------------------------------------------------------
-- create_checkout_order(lines, replaces): open a pending order holding the
-- seats. p_lines: [{ "ticket_type_id": <id>, "quantity": <n> }, ...]
-- p_replaces_order_id: the buyer's earlier order when they re-hold (changed
-- choice, or after SOLD_OUT / expiry). When that order is still pending it is
-- expired and its holds released in this transaction, before the new holds,
-- so the buyer's own earlier hold counts as available. An unknown or
-- non-pending id is ignored.
-- ---------------------------------------------------------------------------
create function public.create_checkout_order(p_lines jsonb, p_replaces_order_id uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_line       jsonb;
  v_ids        bigint[] := '{}';
  v_qty        jsonb := '{}'::jsonb;   -- ticket_type_id -> quantity
  v_total_qty  bigint := 0;
  v_limit      int;
  v_hold_min   int;
  v_tt         public.ticket_types;
  v_ev         public.events;
  v_event      public.events;
  v_count      int := 0;
  v_now        timestamptz := now();
  v_bp         int;
  v_order      public.orders;
  v_line_row   public.order_lines;
  v_hold_id    uuid;
  v_price      int;
  v_n          int;
  v_amount     bigint := 0;
  v_vat        bigint := 0;
  v_out_lines  jsonb := '[]'::jsonb;
begin
  -- 1. Shape: a non-empty array of distinct types with integer quantities >= 1
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'INVALID_LINES';
  end if;
  for v_line in select e from jsonb_array_elements(p_lines) as t(e) loop
    if jsonb_typeof(v_line) <> 'object'
       or jsonb_typeof(v_line -> 'ticket_type_id') is distinct from 'number'
       or jsonb_typeof(v_line -> 'quantity') is distinct from 'number'
       or (v_line ->> 'ticket_type_id') !~ '^[0-9]{1,18}$'
       or (v_line ->> 'quantity') !~ '^[0-9]{1,6}$'
       or (v_line ->> 'quantity')::int < 1
       or v_qty ? (v_line ->> 'ticket_type_id') then
      raise exception 'INVALID_LINES';
    end if;
    v_qty := v_qty || jsonb_build_object(v_line ->> 'ticket_type_id', (v_line ->> 'quantity')::int);
    v_ids := v_ids || (v_line ->> 'ticket_type_id')::bigint;
    v_total_qty := v_total_qty + (v_line ->> 'quantity')::int;
  end loop;

  -- 2. Individual order limit (OQ-11)
  v_limit := (public.setting('individual_order_limit') #>> '{}')::int;
  if v_total_qty > v_limit then
    raise exception 'ORDER_LIMIT';
  end if;

  -- 2b. Release the order this one replaces (review loop 1, amendment A).
  -- Its seats return before availability is checked below.
  if p_replaces_order_id is not null then
    update public.orders set status = 'expired'
     where id = p_replaces_order_id and status = 'pending';
    if found then
      perform public.write_audit('create_checkout_order', 'orders', p_replaces_order_id::text,
        array['status'], 'guest-checkout');
      perform public.release_order_holds(p_replaces_order_id, 'create_checkout_order', 'guest-checkout');
    end if;
  end if;

  -- 3. Lock the types in ascending id order (AD-19), then check each
  perform 1 from public.ticket_types tt where tt.id = any (v_ids) order by tt.id for update;

  for v_tt in select * from public.ticket_types tt where tt.id = any (v_ids) order by tt.id loop
    v_count := v_count + 1;
  end loop;
  if v_count <> cardinality(v_ids) then
    raise exception 'TICKET_TYPE_NOT_FOUND';
  end if;

  for v_tt in select * from public.ticket_types tt where tt.id = any (v_ids) order by tt.id loop
    select * into v_ev from public.events e where e.id = v_tt.event_id;
    if not v_ev.published then
      raise exception 'EVENT_NOT_AVAILABLE';
    end if;
    if v_event.id is null then
      v_event := v_ev;
    elsif v_event.id <> v_ev.id then
      raise exception 'MIXED_EVENTS';
    end if;
  end loop;

  for v_tt in select * from public.ticket_types tt where tt.id = any (v_ids) order by tt.id loop
    select * into v_ev from public.events e where e.id = v_tt.event_id;
    if v_tt.sales_start_at is not null and v_now < v_tt.sales_start_at then
      raise exception 'SALES_NOT_OPEN';
    end if;
    if v_now >= coalesce(v_tt.sales_end_at, v_ev.starts_at) then
      raise exception 'SALES_CLOSED';
    end if;
  end loop;

  for v_tt in select * from public.ticket_types tt where tt.id = any (v_ids) order by tt.id loop
    if public.available_seats(v_tt.id) < (v_qty ->> v_tt.id::text)::int then
      raise exception 'SOLD_OUT';
    end if;
  end loop;

  -- 4. The order, its lines and their holds
  v_hold_min := (public.setting('card_hold_minutes') #>> '{}')::int;
  v_bp := public.vat_rate_bp(v_now);

  insert into public.orders (ticket_type_id, quantity, amount_cents, status, hold_expires_at)
  values (
    case when cardinality(v_ids) = 1 then v_ids[1] end,
    v_total_qty,
    0,
    'pending',
    v_now + make_interval(mins => v_hold_min)
  )
  returning * into v_order;

  -- Lines in the order the buyer listed them
  for v_line in select e from jsonb_array_elements(p_lines) with ordinality as t(e, n) order by n loop
    select * into v_tt from public.ticket_types tt where tt.id = (v_line ->> 'ticket_type_id')::bigint;
    v_n := (v_line ->> 'quantity')::int;
    v_price := public.price_now(v_tt, v_now);

    insert into public.order_lines (order_id, ticket_type_id, quantity, unit_price_cents, line_total_cents, early_bird)
    values (v_order.id, v_tt.id, v_n, v_price, v_price * v_n,
            v_tt.early_bird_price_cents is not null and v_now < v_tt.early_bird_ends_at)
    returning * into v_line_row;
    perform public.write_audit('create_checkout_order', 'order_lines', v_line_row.id::text,
      array['order_id', 'ticket_type_id', 'quantity', 'unit_price_cents', 'line_total_cents', 'early_bird'], 'guest-checkout');

    insert into public.seat_holds (order_line_id, ticket_type_id, quantity, expires_at)
    values (v_line_row.id, v_tt.id, v_n, v_order.hold_expires_at)
    returning id into v_hold_id;
    perform public.write_audit('create_checkout_order', 'seat_holds', v_hold_id::text,
      array['order_line_id', 'ticket_type_id', 'quantity', 'expires_at'], 'guest-checkout');

    v_amount := v_amount + v_line_row.line_total_cents;
    v_vat := v_vat + v_n * public.vat_of(v_price, v_bp);
    v_out_lines := v_out_lines || jsonb_build_array(jsonb_build_object(
      'ticket_type_id', v_tt.id,
      'name', v_tt.name,
      'quantity', v_n,
      'unit_price_cents', v_price,
      'line_total_cents', v_line_row.line_total_cents,
      'early_bird', v_line_row.early_bird));
  end loop;

  update public.orders set amount_cents = v_amount where id = v_order.id returning * into v_order;
  perform public.write_audit('create_checkout_order', 'orders', v_order.id::text,
    array['ticket_type_id', 'quantity', 'amount_cents', 'status', 'hold_expires_at'], 'guest-checkout');

  return jsonb_build_object(
    'order_id', v_order.id,
    'hold_expires_at', v_order.hold_expires_at,
    'amount_cents', v_order.amount_cents,
    'vat_cents', v_vat,
    'event', jsonb_build_object('slug', v_event.slug, 'title', v_event.title),
    'lines', v_out_lines);
end $$;

-- ---------------------------------------------------------------------------
-- release_order_holds: internal; mark the order's live holds released and
-- audit each. Returns how many were released.
-- ---------------------------------------------------------------------------
create function public.release_order_holds(p_order_id uuid, p_action text, p_job text)
returns int
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id     uuid;
  v_count  int := 0;
begin
  for v_id in
    update public.seat_holds h
       set released_at = now()
      from public.order_lines l
     where l.id = h.order_line_id and l.order_id = p_order_id and h.released_at is null
    returning h.id
  loop
    perform public.write_audit(p_action, 'seat_holds', v_id::text, array['released_at'], p_job);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- fail_order: PayFast CANCELLED / FAILED. Only a pending order changes; its
-- holds are released.
-- ---------------------------------------------------------------------------
create or replace function public.fail_order(p_order_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
begin
  update public.orders set status = 'failed'
   where id = p_order_id and status = 'pending';
  if not found then return false; end if;

  perform public.write_audit('fail_order', 'orders', p_order_id::text, array['status'], 'payfast-itn');
  perform public.release_order_holds(p_order_id, 'fail_order', 'payfast-itn');
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- expire_unpaid_orders: pg_cron every 10 minutes. Pending orders whose hold
-- lapsed become expired and release their holds. Returns the order count.
-- ---------------------------------------------------------------------------
create or replace function public.expire_unpaid_orders()
returns integer
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id     uuid;
  v_count  integer := 0;
begin
  for v_id in
    update public.orders set status = 'expired'
     where status = 'pending'
       and coalesce(hold_expires_at, created_at + interval '30 minutes') < now()
    returning id
  loop
    perform public.write_audit('expire_unpaid_orders', 'orders', v_id::text, array['status'], 'expire-unpaid-orders');
    perform public.release_order_holds(v_id, 'expire_unpaid_orders', 'expire-unpaid-orders');
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- my_tickets: same rows as E01, ticket type now read from the ticket itself
-- ---------------------------------------------------------------------------
create or replace function public.my_tickets(p_ticket_id uuid default null)
returns table (
  id               uuid,
  state            text,
  holder_name      text,
  checked_in_at    timestamptz,
  ticket_type      text,
  event_title      text,
  event_starts_at  timestamptz,
  event_ends_at    timestamptz,
  event_venue      text,
  event_city       text
)
language sql stable security definer
set search_path = ''
as $$
  select t.id,
         case when t.voided_at is not null then 'void'
              when t.checked_in_at is not null then 'checked_in'
              else 'active' end,
         coalesce(nullif(btrim(concat_ws(' ', hd.first_name, hd.last_name)), ''), o.buyer_name),
         t.checked_in_at,
         tt.name,
         e.title,
         e.starts_at,
         e.ends_at,
         e.venue,
         e.city
    from public.tickets t
    join public.orders o on o.id = t.order_id
    join public.ticket_types tt on tt.id = t.ticket_type_id
    join public.events e on e.id = tt.event_id
    left join public.delegates hd on hd.id = t.delegate_id
   where o.status = 'paid'
     and (case when p_ticket_id is null then t.voided_at is null else t.id = p_ticket_id end)
     and public.can_see_ticket(t.id)
   order by e.starts_at, t.created_at, t.id
$$;

-- ---------------------------------------------------------------------------
-- Policies (to authenticated only, select only): staff read the order detail
-- the way E01 lets them read orders and tickets.
-- ---------------------------------------------------------------------------
create policy "finance and event team read order lines" on public.order_lines
  for select to authenticated
  using ((select public.has_role('finance')) or (select public.has_role('event_team')));

create policy "finance and event team read seat holds" on public.seat_holds
  for select to authenticated
  using ((select public.has_role('finance')) or (select public.has_role('event_team')));

create policy "finance and event team read order delegates" on public.order_delegates
  for select to authenticated
  using ((select public.has_role('finance')) or (select public.has_role('event_team')));

-- ---------------------------------------------------------------------------
-- Table grants (AD-8): reads under RLS; writes only through functions
-- ---------------------------------------------------------------------------
revoke all on table public.order_lines, public.seat_holds, public.order_delegates
  from public, anon, authenticated, service_role;
grant select on table public.order_lines, public.seat_holds, public.order_delegates
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Function grants (AD-27). Server-only callables; internal helpers for nobody
-- (portal functions reach them as their owner). available_seats is granted to
-- service_role because the security-invoker ticket_availability view calls it.
-- ---------------------------------------------------------------------------
revoke execute on function public.create_checkout_order(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.create_checkout_order(jsonb, uuid) to service_role;

revoke execute on function public.available_seats(bigint) from public, anon, authenticated;
grant execute on function public.available_seats(bigint) to service_role;

revoke execute on function public.setting(text) from public, anon, authenticated, service_role;
revoke execute on function public.vat_rate_bp(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.vat_of(int, int) from public, anon, authenticated, service_role;
revoke execute on function public.price_now(public.ticket_types, timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.find_or_create_delegate(text, text, text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.release_order_holds(uuid, text, text) from public, anon, authenticated, service_role;

-- create or replace keeps the earlier grants; restate them (AD-27)
revoke execute on function public.fail_order(uuid) from public, anon, authenticated;
grant execute on function public.fail_order(uuid) to service_role;
revoke execute on function public.expire_unpaid_orders() from public, anon, authenticated;
grant execute on function public.expire_unpaid_orders() to service_role;
revoke execute on function public.my_tickets(uuid) from public, anon;
grant execute on function public.my_tickets(uuid) to authenticated;
