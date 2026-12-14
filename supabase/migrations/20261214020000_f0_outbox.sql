-- ============================================================================
-- F0 email outbox and job heartbeats (AD-14, AD-15, AD-20, AD-27, AD-28;
-- F0-REQ-08, F0-REQ-09, F0-REQ-10, F0-REQ-11, F0-REQ-26, F0-REQ-27)
--
-- * email_outbox: one row per application email, inserted in the same
--   transaction as the change that causes it. The Worker's Cron Trigger
--   (worker/jobs/outbox.js) drains it every minute; the ITN handler also
--   starts a drain right after a payment.
-- * claim_outbox / mark_outbox_sent / mark_outbox_failed: the drain's state
--   transitions, each audited (job outbox-drain). A claim is a 5-minute lease;
--   a crashed drain's rows are claimed again once the lease expires, and
--   Resend's Idempotency-Key (the row id) stops a second delivery.
-- * Retries: up to 8 attempts, backoff 2^(attempts-1) minutes capped at 60.
-- * job_heartbeats + record_heartbeat: liveness of the drain (AD-28). Not
--   audited: the heartbeat row is its own record (1,440 runs a day).
-- * outbox_status: aggregates for the console warning (no personal data).
-- * complete_order is redefined to enqueue the ticket email and write audit
--   rows for every row it changes.
-- Forward-only; checked by supabase/tests/f0_outbox_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.email_outbox (
  id               uuid primary key default gen_random_uuid(),
  template         text not null,
  recipient        text not null,
  data             jsonb not null default '{}'::jsonb,
  order_id         uuid references public.orders(id),
  status           text not null default 'pending'
                   check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts         int not null default 0 check (attempts >= 0),
  next_attempt_at  timestamptz not null default now(),
  claimed_at       timestamptz,
  sent_at          timestamptz,
  provider_id      text,
  last_error       text,
  created_at       timestamptz not null default now()
);

comment on table public.email_outbox is
  'Transactional email outbox (AD-14). Template key + recipient + data snapshot; drained by the Worker cron.';
comment on column public.email_outbox.last_error is
  'HTTP status and Resend error name only (e.g. "HTTP 500 internal_server_error"); never message text.';

create index email_outbox_status_due_idx on public.email_outbox (status, next_attempt_at);
create index email_outbox_order_idx on public.email_outbox (order_id);

create table public.job_heartbeats (
  job           text primary key,
  last_beat_at  timestamptz not null default now(),
  details       jsonb not null default '{}'::jsonb
);

comment on table public.job_heartbeats is
  'Last run of each Worker job (AD-28). The console warns when outbox-drain is over an hour old.';

alter table public.email_outbox enable row level security;
alter table public.job_heartbeats enable row level security;

-- No policies: only the security-definer functions below write, and only the
-- Worker (service_role) reads.
revoke all on table public.email_outbox from public, anon, authenticated, service_role;
revoke all on table public.job_heartbeats from public, anon, authenticated, service_role;
grant select on table public.email_outbox to service_role;
grant select on table public.job_heartbeats to service_role;

-- ---------------------------------------------------------------------------
-- complete_order: mark paid, count the seats, issue tickets and enqueue the
-- ticket email, all in one transaction (AD-9 seed, AD-14). Idempotent: a
-- repeated notification changes nothing and returns no rows.
-- ---------------------------------------------------------------------------
create or replace function public.complete_order(p_order_id uuid, p_pf_payment_id text)
returns setof public.tickets
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  o           public.orders;
  tt          public.ticket_types;
  ev          public.events;
  v_ticket    public.tickets;
  v_tickets   jsonb := '[]'::jsonb;
  v_outbox    uuid;
begin
  update public.orders
     set status = 'paid', pf_payment_id = p_pf_payment_id, paid_at = now()
   where id = p_order_id and status in ('pending', 'expired')
  returning * into o;
  if not found then return; end if;
  perform public.write_audit('complete_order', 'orders', o.id::text,
    array['status', 'pf_payment_id', 'paid_at'], 'payfast-itn');

  update public.ticket_types set sold = sold + o.quantity
   where id = o.ticket_type_id
  returning * into tt;
  perform public.write_audit('complete_order', 'ticket_types', tt.id::text, array['sold'], 'payfast-itn');

  for v_ticket in
    insert into public.tickets (order_id)
    select o.id from generate_series(1, o.quantity)
    returning *
  loop
    perform public.write_audit('complete_order', 'tickets', v_ticket.id::text,
      array['id', 'order_id', 'created_at'], 'payfast-itn');
    v_tickets := v_tickets || jsonb_build_array(jsonb_build_object('id', v_ticket.id));
    return next v_ticket;
  end loop;

  select * into ev from public.events where id = tt.event_id;

  -- Snapshot of everything worker/email/templates/ticket-confirmation.js needs
  insert into public.email_outbox (template, recipient, data, order_id)
  values (
    'ticket-confirmation',
    o.buyer_email,
    jsonb_build_object(
      'order', jsonb_build_object(
        'id', o.id, 'buyer_name', o.buyer_name, 'quantity', o.quantity, 'amount_cents', o.amount_cents),
      'event', jsonb_build_object(
        'title', ev.title, 'starts_at', ev.starts_at, 'venue', ev.venue, 'city', ev.city),
      'ticket_type', jsonb_build_object('name', tt.name),
      'tickets', v_tickets
    ),
    o.id
  )
  returning id into v_outbox;
  perform public.write_audit('complete_order', 'email_outbox', v_outbox::text,
    array['template', 'recipient', 'data', 'order_id', 'status'], 'payfast-itn');

  return;
end $$;

-- ---------------------------------------------------------------------------
-- claim_outbox: lease up to p_batch due rows to one drain (AD-14).
-- 1. Rows whose lease expired after the 8th attempt become failed.
-- 2. Pending rows that are due, and sending rows whose 5-minute lease
--    expired, are claimed oldest first with `for update skip locked`, so two
--    drains never claim the same row.
-- ---------------------------------------------------------------------------
create function public.claim_outbox(p_batch int)
returns setof public.email_outbox
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id   uuid;
  v_row  public.email_outbox;
begin
  if p_batch is null or p_batch < 1 or p_batch > 100 then
    raise exception 'INVALID_BATCH';
  end if;

  for v_id in
    update public.email_outbox o
       set status = 'failed', last_error = 'LEASE_EXPIRED'
     where o.id in (
       select id from public.email_outbox
        where status = 'sending' and claimed_at < now() - interval '5 minutes' and attempts >= 8
        for update skip locked
     )
    returning o.id
  loop
    perform public.write_audit('claim_outbox', 'email_outbox', v_id::text,
      array['status', 'last_error'], 'outbox-drain');
  end loop;

  for v_row in
    update public.email_outbox o
       set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
     where o.id in (
       select id from public.email_outbox
        where (status = 'pending' and next_attempt_at <= now())
           or (status = 'sending' and claimed_at < now() - interval '5 minutes' and attempts < 8)
        order by created_at, id
        limit p_batch
        for update skip locked
     )
    returning o.*
  loop
    perform public.write_audit('claim_outbox', 'email_outbox', v_row.id::text,
      array['status', 'claimed_at', 'attempts'], 'outbox-drain');
    return next v_row;
  end loop;
  return;
end $$;

-- ---------------------------------------------------------------------------
-- mark_outbox_sent: Resend accepted the email. Returns true when the row
-- (still leased) was marked sent.
-- ---------------------------------------------------------------------------
create function public.mark_outbox_sent(p_id uuid, p_provider_id text)
returns boolean
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
begin
  update public.email_outbox
     set status = 'sent', sent_at = now(), provider_id = p_provider_id, last_error = null
   where id = p_id and status = 'sending';
  if not found then return false; end if;

  perform public.write_audit('mark_outbox_sent', 'email_outbox', p_id::text,
    array['status', 'sent_at', 'provider_id', 'last_error'], 'outbox-drain');
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- mark_outbox_failed: a send failed. Permanent failures and the 8th attempt
-- end as failed; anything else goes back to pending with backoff
-- 2^(attempts-1) minutes, capped at 60. Returns the new status, or null when
-- the row was not leased.
-- ---------------------------------------------------------------------------
create function public.mark_outbox_failed(p_id uuid, p_error text, p_permanent boolean)
returns text
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_status text;
begin
  update public.email_outbox
     set status = case when coalesce(p_permanent, false) or attempts >= 8 then 'failed' else 'pending' end,
         next_attempt_at = case
           when coalesce(p_permanent, false) or attempts >= 8 then next_attempt_at
           else now() + least(power(2, greatest(attempts, 1) - 1), 60) * interval '1 minute'
         end,
         last_error = left(coalesce(p_error, 'UNKNOWN'), 200)
   where id = p_id and status = 'sending'
  returning status into v_status;
  if not found then return null; end if;

  perform public.write_audit('mark_outbox_failed', 'email_outbox', p_id::text,
    array['status', 'next_attempt_at', 'last_error'], 'outbox-drain');
  return v_status;
end $$;

-- ---------------------------------------------------------------------------
-- record_heartbeat: the drain writes one on every run (AD-28)
-- ---------------------------------------------------------------------------
create function public.record_heartbeat(p_job text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
begin
  insert into public.job_heartbeats (job, last_beat_at, details)
  values (p_job, now(), coalesce(p_details, '{}'::jsonb))
  on conflict (job) do update set last_beat_at = excluded.last_beat_at, details = excluded.details;
end $$;

-- ---------------------------------------------------------------------------
-- outbox_status: aggregates for /api/admin/ops-status. `pending` counts
-- pending + sending; staleness uses created_at.
-- ---------------------------------------------------------------------------
create function public.outbox_status(p_stale_after interval default interval '15 minutes')
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'pending',           count(*) filter (where o.status in ('pending', 'sending')),
    'stale_pending',     count(*) filter (where o.status in ('pending', 'sending')
                                            and o.created_at < now() - p_stale_after),
    'oldest_pending_at', min(o.created_at) filter (where o.status in ('pending', 'sending')),
    'failed',            count(*) filter (where o.status = 'failed'),
    'last_beat_at',      (select h.last_beat_at from public.job_heartbeats h where h.job = 'outbox-drain')
  )
  from public.email_outbox o
$$;

-- ---------------------------------------------------------------------------
-- Grants (AD-27): server only
-- ---------------------------------------------------------------------------
revoke execute on function public.complete_order(uuid, text) from public, anon, authenticated;
grant execute on function public.complete_order(uuid, text) to service_role;

revoke execute on function public.claim_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_outbox(int) to service_role;

revoke execute on function public.mark_outbox_sent(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_outbox_sent(uuid, text) to service_role;

revoke execute on function public.mark_outbox_failed(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.mark_outbox_failed(uuid, text, boolean) to service_role;

revoke execute on function public.record_heartbeat(text, jsonb) from public, anon, authenticated;
grant execute on function public.record_heartbeat(text, jsonb) to service_role;

revoke execute on function public.outbox_status(interval) from public, anon, authenticated;
grant execute on function public.outbox_status(interval) to service_role;
