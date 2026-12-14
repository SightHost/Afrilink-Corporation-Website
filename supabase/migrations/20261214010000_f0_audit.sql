-- ============================================================================
-- F0 audit log (INV-11, AD-8, AD-20, AD-27; F0-REQ-12, F0-REQ-13)
--
-- * audit_log: append-only. Rows hold ids and field names only, never
--   personal values (AD-20), so anonymisation never needs an audit edit.
-- * write_audit(): the one helper portal functions call to add a row.
-- * Portal functions carry `set app.via_fn = 'on'` beside
--   `set search_path = ''`. Postgres sets it on entry and restores the prior
--   value on exit, so an edit made later in the same transaction outside a
--   function is still seen as manual.
-- * audit_manual_edit(): row trigger on orders and tickets that writes a
--   `source = 'sql'` row for any change made outside a portal function
--   (OKR-4 counts these). Later epics attach it to payments, documents and
--   user_roles.
-- * create_order is redefined to write its audit row; fail_order and
--   expire_unpaid_orders replace the raw updates in the ITN handler and the
--   pg_cron job.
--
-- Action names: function rows use the function name (`complete_order`);
-- manual rows use the operation (`insert`, `update`, `delete`).
-- Jobs: guest-checkout, payfast-itn, expire-unpaid-orders, outbox-drain.
-- Forward-only; checked by supabase/tests/f0_audit_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id              bigint generated always as identity primary key,
  occurred_at     timestamptz not null default now(),
  actor_kind      text not null check (actor_kind in ('user', 'system', 'sql')),
  actor_id        uuid,
  job             text,
  source          text not null check (source in ('function', 'sql')),
  action          text not null,
  entity          text not null,
  entity_id       text not null,
  changed_fields  text[] not null default '{}',
  db_role         text not null,
  constraint audit_log_user_has_actor check (actor_kind <> 'user' or actor_id is not null),
  constraint audit_log_system_has_job check (actor_kind <> 'system' or job is not null),
  constraint audit_log_source_matches_actor check ((source = 'sql') = (actor_kind = 'sql'))
);

comment on table public.audit_log is
  'Append-only audit trail (INV-11, AD-20). Ids and field names only, never personal values.';
comment on column public.audit_log.action is
  'Function name for source = function rows; insert, update or delete for source = sql rows.';
comment on column public.audit_log.db_role is
  'Database role of the session that made the change (the SET ROLE role, else the login role).';

create index audit_log_entity_idx on public.audit_log (entity, entity_id, occurred_at);
create index audit_log_source_idx on public.audit_log (source, occurred_at);

alter table public.audit_log enable row level security;

-- No role writes the table directly: rows come only from the security-definer
-- functions below. The Worker (service_role) may read it.
revoke all on table public.audit_log from public, anon, authenticated, service_role;
grant select on table public.audit_log to service_role;

-- ---------------------------------------------------------------------------
-- Append-only guard: no update, delete or truncate, whoever asks
-- ---------------------------------------------------------------------------
create function public.audit_log_append_only()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'AUDIT_LOG_APPEND_ONLY';
end $$;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function public.audit_log_append_only();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.audit_log_append_only();

-- ---------------------------------------------------------------------------
-- Session role: inside a security-definer function current_user is always
-- the owner, so read the role the session set (PostgREST: service_role,
-- authenticated) and fall back to the login role (SQL editor: postgres).
-- ---------------------------------------------------------------------------
create function public.audit_session_role()
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(current_setting('role', true), 'none'), session_user::text)
$$;

-- ---------------------------------------------------------------------------
-- write_audit: one row per changed row, called inside the portal function's
-- transaction. A signed-in caller is recorded as `user` + auth.uid();
-- otherwise the row is `system` + the job name.
-- ---------------------------------------------------------------------------
create function public.write_audit(
  p_action          text,
  p_entity          text,
  p_entity_id       text,
  p_changed_fields  text[],
  p_job             text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  insert into public.audit_log
    (actor_kind, actor_id, job, source, action, entity, entity_id, changed_fields, db_role)
  values (
    case when v_uid is null then 'system' else 'user' end,
    v_uid,
    p_job,
    'function',
    p_action,
    p_entity,
    p_entity_id,
    coalesce(p_changed_fields, '{}'),
    public.audit_session_role()
  );
end $$;

-- ---------------------------------------------------------------------------
-- audit_manual_edit: flags changes made outside portal functions (AD-20)
-- ---------------------------------------------------------------------------
create function public.audit_manual_edit()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old     jsonb;
  v_new     jsonb;
  v_fields  text[];
  v_id      text;
begin
  if coalesce(current_setting('app.via_fn', true), '') = 'on' then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_id := v_new ->> 'id';
    select coalesce(array_agg(k order by k), '{}') into v_fields from jsonb_object_keys(v_new) as t(k);
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old);
    v_id := v_old ->> 'id';
    select coalesce(array_agg(k order by k), '{}') into v_fields from jsonb_object_keys(v_old) as t(k);
  else
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_id := v_new ->> 'id';
    select coalesce(array_agg(k order by k), '{}') into v_fields
      from jsonb_object_keys(v_new) as t(k)
     where v_new -> k is distinct from v_old -> k;
  end if;

  insert into public.audit_log
    (actor_kind, actor_id, job, source, action, entity, entity_id, changed_fields, db_role)
  values ('sql', auth.uid(), null, 'sql', lower(tg_op), tg_table_name, coalesce(v_id, ''), v_fields,
          public.audit_session_role());
  return null;
end $$;

create trigger orders_audit_manual_edit
  after insert or update or delete on public.orders
  for each row execute function public.audit_manual_edit();

create trigger tickets_audit_manual_edit
  after insert or update or delete on public.tickets
  for each row execute function public.audit_manual_edit();

-- ---------------------------------------------------------------------------
-- create_order: unchanged rules (baseline), now schema-qualified, marked as a
-- portal function, and audited (job guest-checkout).
-- ---------------------------------------------------------------------------
create or replace function public.create_order(
  p_ticket_type_id bigint,
  p_quantity       int,
  p_name           text,
  p_email          text,
  p_phone          text default null
) returns public.orders
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  tt        public.ticket_types;
  ev        public.events;
  reserved  int;
  o         public.orders;
begin
  select * into tt from public.ticket_types where id = p_ticket_type_id for update;
  if not found then raise exception 'TICKET_TYPE_NOT_FOUND'; end if;

  select * into ev from public.events where id = tt.event_id;
  if not ev.published then raise exception 'EVENT_NOT_AVAILABLE'; end if;
  if now() >= coalesce(tt.sales_end_at, ev.starts_at) then raise exception 'SALES_CLOSED'; end if;
  if p_quantity < 1 or p_quantity > 10 then raise exception 'INVALID_QUANTITY'; end if;

  select coalesce(sum(quantity), 0) into reserved from public.orders
   where ticket_type_id = tt.id and status = 'pending'
     and created_at > now() - interval '30 minutes';

  if tt.sold + reserved + p_quantity > tt.capacity then raise exception 'SOLD_OUT'; end if;

  insert into public.orders (ticket_type_id, quantity, amount_cents, buyer_name, buyer_email, buyer_phone)
  values (tt.id, p_quantity, tt.price_cents * p_quantity, trim(p_name), lower(trim(p_email)), nullif(trim(p_phone), ''))
  returning * into o;

  perform public.write_audit('create_order', 'orders', o.id::text,
    array['ticket_type_id', 'quantity', 'amount_cents', 'buyer_name', 'buyer_email', 'buyer_phone', 'status'],
    'guest-checkout');

  return o;
end $$;

-- ---------------------------------------------------------------------------
-- fail_order: PayFast CANCELLED / FAILED. Only a pending order changes.
-- Returns true when the order was marked failed.
-- ---------------------------------------------------------------------------
create function public.fail_order(p_order_id uuid)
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
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- expire_unpaid_orders: pg_cron every 10 minutes. Pending orders older than
-- 30 minutes become expired, one audit row each. Returns the count.
-- ---------------------------------------------------------------------------
create function public.expire_unpaid_orders()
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
     where status = 'pending' and created_at < now() - interval '30 minutes'
    returning id
  loop
    perform public.write_audit('expire_unpaid_orders', 'orders', v_id::text, array['status'], 'expire-unpaid-orders');
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Grants (AD-27). Callable functions: service_role only. Internal helpers and
-- trigger functions: nobody (portal functions reach them as their owner), so
-- the Worker cannot forge `source = 'function'` rows through /rpc.
-- ---------------------------------------------------------------------------
revoke execute on function public.create_order(bigint, int, text, text, text) from public, anon, authenticated;
grant execute on function public.create_order(bigint, int, text, text, text) to service_role;

revoke execute on function public.fail_order(uuid) from public, anon, authenticated;
grant execute on function public.fail_order(uuid) to service_role;

revoke execute on function public.expire_unpaid_orders() from public, anon, authenticated;
grant execute on function public.expire_unpaid_orders() to service_role;

revoke execute on function public.write_audit(text, text, text, text[], text) from public, anon, authenticated, service_role;
revoke execute on function public.audit_session_role() from public, anon, authenticated, service_role;
revoke execute on function public.audit_manual_edit() from public, anon, authenticated, service_role;
revoke execute on function public.audit_log_append_only() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Order expiry now goes through the audited function (same schedule).
-- ---------------------------------------------------------------------------
select cron.unschedule('expire-unpaid-orders')
 where exists (select 1 from cron.job where jobname = 'expire-unpaid-orders');
select cron.schedule('expire-unpaid-orders', '*/10 * * * *', $$select public.expire_unpaid_orders()$$);
