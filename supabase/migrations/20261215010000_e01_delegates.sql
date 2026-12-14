-- ============================================================================
-- E01 delegates and My Tickets (INV-7, INV-9, INV-11, AD-8, AD-16, AD-17,
-- AD-20, AD-26, AD-27; E01-REQ-15..20, OKR-3)
--
-- * delegates: one person per lower-cased, trimmed email (AD-16). user_id
--   links the sign-in account whose *verified* email matches; only the link
--   triggers below set it. Nobody can change a delegate's email from the
--   portal (no function takes one); the admin merge / correction function is
--   deferred.
-- * tickets gain delegate_id (the named delegate; E02/E03 fill it) and
--   voided_at (E03/E04 set it). Both stay null for existing tickets: a legacy
--   ticket belongs to its order's buyer through can_see_ticket.
-- * portal_actions: one row per self-service action, ids only (AD-26), so
--   OKR-3 is `select action, count(*) from portal_actions group by action`.
-- * can_see_ticket(ticket): the one "who may see a ticket" rule (AD-16). E01:
--   the caller's linked delegate is the ticket's delegate or the order's
--   buyer. E03 adds the company-booker clause here.
-- * my_tickets(ticket?): the caller's paid tickets as one flat row each.
-- * record_portal_action(action, ticket?): tickets_listed / ticket_viewed.
-- * update_my_details(...): the caller's own delegate row (never the email),
--   audited with the changed field names, plus a details_saved action.
-- * sync_delegate_link (auth.users) and sync_buyer_delegate (orders paid):
--   keep the account <-> delegate link on the verified email, and create the
--   buyer's delegate when an order is paid. Each swallows its own failure as
--   a WARNING, so sign-in and payment never fail because of a link.
--
-- Backfill (one-off, below): a delegate for every distinct paid buyer_email
-- (from the latest paid order's name and phone), then links to confirmed
-- accounts with that email. It runs with app.via_fn on so its rows are not
-- counted as manual edits, and it writes no audit rows: this migration is the
-- record of it.
--
-- Error codes: FORBIDDEN, INVALID_ACTION, INVALID_DETAILS.
-- Audit actions: create_delegate, link_delegate, unlink_delegate (job
-- delegate-link), update_my_details (job portal).
-- Forward-only; checked by supabase/tests/e01_delegates_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------
create table public.delegates (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique check (email = lower(btrim(email)) and email <> ''),
  first_name  text,
  last_name   text,
  phone       text,
  job_title   text,
  company     text,
  user_id     uuid unique references auth.users (id) on delete set null,
  linked_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.delegates is
  'One person per lower-cased email (AD-16). user_id links the account with the same verified email; set only by the link triggers.';

alter table public.delegates enable row level security;

create trigger delegates_audit_manual_edit
  after insert or update or delete on public.delegates
  for each row execute function public.audit_manual_edit();

alter table public.tickets
  add column delegate_id uuid references public.delegates (id),
  add column voided_at   timestamptz;

comment on column public.tickets.delegate_id is 'The named delegate (E02/E03 assign it). Null: the order''s buyer holds the ticket.';
comment on column public.tickets.voided_at is 'Set when the ticket stops working (replacement, refund). A void ticket never admits.';

create index tickets_delegate_idx on public.tickets (delegate_id);
create index orders_buyer_email_idx on public.orders (buyer_email);

create table public.portal_actions (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  user_id      uuid references auth.users (id) on delete set null,
  delegate_id  uuid not null references public.delegates (id) on delete cascade,
  action       text not null check (action in ('tickets_listed', 'ticket_viewed', 'details_saved')),
  ticket_id    uuid references public.tickets (id) on delete set null
);

comment on table public.portal_actions is
  'Self-service actions for OKR-3. Ids only, never personal values (AD-26).';

create index portal_actions_action_idx on public.portal_actions (action, occurred_at);

alter table public.portal_actions enable row level security;

-- ---------------------------------------------------------------------------
-- can_see_ticket: the caller's linked delegate is named on the ticket, or
-- bought its order. No session, or no linked delegate → false.
-- E03 adds the company-booker clause here (AD-16).
-- ---------------------------------------------------------------------------
create function public.can_see_ticket(p_ticket_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.delegates d
      join public.tickets t on t.id = p_ticket_id
      join public.orders o on o.id = t.order_id
     where d.user_id = auth.uid()
       and (t.delegate_id = d.id or o.buyer_email = d.email)
  )
$$;

-- ---------------------------------------------------------------------------
-- my_tickets: paid tickets the caller may see. No id → the live (non-void)
-- ones, by event start, then ticket age and id. An id → that ticket, even
-- when void (the detail page says so). Nothing else leaks: an unknown id and
-- someone else's ticket both return no row.
-- ---------------------------------------------------------------------------
create function public.my_tickets(p_ticket_id uuid default null)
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
    join public.ticket_types tt on tt.id = o.ticket_type_id
    join public.events e on e.id = tt.event_id
    left join public.delegates hd on hd.id = t.delegate_id
   where o.status = 'paid'
     and (case when p_ticket_id is null then t.voided_at is null else t.id = p_ticket_id end)
     and public.can_see_ticket(t.id)
   order by e.starts_at, t.created_at, t.id
$$;

-- ---------------------------------------------------------------------------
-- record_portal_action: tickets_listed, or ticket_viewed for a ticket the
-- caller may see. The caller is checked first (AD-27).
-- ---------------------------------------------------------------------------
create function public.record_portal_action(p_action text, p_ticket_id uuid default null)
returns void
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_delegate uuid;
begin
  select d.id into v_delegate from public.delegates d where d.user_id = auth.uid();
  if v_delegate is null then
    raise exception 'FORBIDDEN';
  end if;
  if p_action is null or p_action not in ('tickets_listed', 'ticket_viewed') then
    raise exception 'INVALID_ACTION';
  end if;
  if p_action = 'ticket_viewed' and (p_ticket_id is null or not public.can_see_ticket(p_ticket_id)) then
    raise exception 'FORBIDDEN';
  end if;

  insert into public.portal_actions (user_id, delegate_id, action, ticket_id)
  values (auth.uid(), v_delegate, p_action, case when p_action = 'ticket_viewed' then p_ticket_id end);
end $$;

-- ---------------------------------------------------------------------------
-- update_my_details: the caller's own delegate row. Names required (≤ 100),
-- phone digits and + ( ) - and spaces (6..30), job title and company ≤ 120;
-- empty optional values become null. The email never changes here (AD-16).
-- Changed fields → updated_at and one audit row naming them; every save
-- (changed or not) → one details_saved action. Returns the row.
-- ---------------------------------------------------------------------------
create function public.update_my_details(
  p_first_name  text,
  p_last_name   text,
  p_phone       text default null,
  p_job_title   text default null,
  p_company     text default null
) returns public.delegates
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  d          public.delegates;
  v_first    text := nullif(btrim(p_first_name), '');
  v_last     text := nullif(btrim(p_last_name), '');
  v_phone    text := nullif(btrim(p_phone), '');
  v_job      text := nullif(btrim(p_job_title), '');
  v_company  text := nullif(btrim(p_company), '');
  v_changed  text[] := '{}';
begin
  select * into d from public.delegates where user_id = auth.uid() for update;
  if not found then
    raise exception 'FORBIDDEN';
  end if;

  if v_first is null or v_last is null
     or length(v_first) > 100 or length(v_last) > 100
     or (v_phone is not null and v_phone !~ '^[0-9 +()-]{6,30}$')
     or length(coalesce(v_job, '')) > 120
     or length(coalesce(v_company, '')) > 120 then
    raise exception 'INVALID_DETAILS';
  end if;

  if d.first_name is distinct from v_first then v_changed := v_changed || 'first_name'::text; end if;
  if d.last_name is distinct from v_last then v_changed := v_changed || 'last_name'::text; end if;
  if d.phone is distinct from v_phone then v_changed := v_changed || 'phone'::text; end if;
  if d.job_title is distinct from v_job then v_changed := v_changed || 'job_title'::text; end if;
  if d.company is distinct from v_company then v_changed := v_changed || 'company'::text; end if;

  if cardinality(v_changed) > 0 then
    update public.delegates
       set first_name = v_first, last_name = v_last, phone = v_phone, job_title = v_job, company = v_company,
           updated_at = now()
     where id = d.id
    returning * into d;
    perform public.write_audit('update_my_details', 'delegates', d.id::text, v_changed, 'portal');
  end if;

  insert into public.portal_actions (user_id, delegate_id, action) values (auth.uid(), d.id, 'details_saved');
  return d;
end $$;

-- ---------------------------------------------------------------------------
-- Name split for buyer delegates: first word → first_name, the rest →
-- last_name ("Thandi Mokoena Dube" → "Thandi", "Mokoena Dube").
-- ---------------------------------------------------------------------------
create function public.split_buyer_name(p_name text, out first_name text, out last_name text)
language sql immutable security definer
set search_path = ''
as $$
  select nullif(m[1], ''), nullif(btrim(m[2]), '')
    from (select regexp_match(btrim(coalesce(p_name, '')), '^(\S+)\s*(.*)$') as m) s
$$;

-- ---------------------------------------------------------------------------
-- sync_delegate_link: after an account is created or its email or
-- confirmation changes. Unlinks any delegate linked to this account whose
-- email is no longer the account's (or when the account is unconfirmed),
-- then links the unlinked delegate of the verified email. A delegate's email
-- never changes, so a self-service email change cannot carry the link.
-- ---------------------------------------------------------------------------
create function public.sync_delegate_link()
returns trigger
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_email      text := lower(btrim(coalesce(new.email, '')));
  v_confirmed  boolean := new.email_confirmed_at is not null and lower(btrim(coalesce(new.email, ''))) <> '';
  v_id         uuid;
begin
  if tg_op = 'UPDATE'
     and old.email is not distinct from new.email
     and old.email_confirmed_at is not distinct from new.email_confirmed_at then
    return null;
  end if;

  begin
    for v_id in
      update public.delegates d
         set user_id = null, linked_at = null, updated_at = now()
       where d.user_id = new.id and (not v_confirmed or d.email <> v_email)
      returning d.id
    loop
      perform public.write_audit('unlink_delegate', 'delegates', v_id::text, array['user_id', 'linked_at'], 'delegate-link');
    end loop;

    if v_confirmed then
      update public.delegates d
         set user_id = new.id, linked_at = now(), updated_at = now()
       where d.email = v_email and d.user_id is null
         and not exists (select 1 from public.delegates d2 where d2.user_id = new.id)
      returning d.id into v_id;
      if found then
        perform public.write_audit('link_delegate', 'delegates', v_id::text, array['user_id', 'linked_at'], 'delegate-link');
      end if;
    end if;
  exception when others then
    raise warning 'DELEGATE_LINK_FAILED: %', sqlstate;
  end;
  return null;
end $$;

create trigger auth_users_sync_delegate_link
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function public.sync_delegate_link();

-- ---------------------------------------------------------------------------
-- sync_buyer_delegate: when an order becomes paid, the buyer's delegate
-- exists (created from the buyer's name and phone when new), and is linked
-- when a confirmed account has that email. Runs inside complete_order's
-- transaction; a failure is a WARNING and the payment still commits.
-- ---------------------------------------------------------------------------
create function public.sync_buyer_delegate()
returns trigger
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_email  text := lower(btrim(coalesce(new.buyer_email, '')));
  v_id     uuid;
begin
  if v_email = '' then
    return null;
  end if;

  begin
    insert into public.delegates (email, first_name, last_name, phone)
    select v_email, n.first_name, n.last_name, nullif(btrim(new.buyer_phone), '')
      from public.split_buyer_name(new.buyer_name) n
    on conflict (email) do nothing
    returning id into v_id;
    if v_id is not null then
      perform public.write_audit('create_delegate', 'delegates', v_id::text,
        array['email', 'first_name', 'last_name', 'phone'], 'delegate-link');
    end if;

    update public.delegates d
       set user_id = u.id, linked_at = now(), updated_at = now()
      from auth.users u
     where d.email = v_email and d.user_id is null
       and lower(btrim(u.email)) = v_email and u.email_confirmed_at is not null
       and not exists (select 1 from public.delegates d2 where d2.user_id = u.id)
    returning d.id into v_id;
    if found then
      perform public.write_audit('link_delegate', 'delegates', v_id::text, array['user_id', 'linked_at'], 'delegate-link');
    end if;
  exception when others then
    raise warning 'DELEGATE_LINK_FAILED: %', sqlstate;
  end;
  return null;
end $$;

create trigger orders_sync_buyer_delegate
  after insert or update of status on public.orders
  for each row when (new.status = 'paid')
  execute function public.sync_buyer_delegate();

-- ---------------------------------------------------------------------------
-- Policies (to authenticated only, select only)
-- ---------------------------------------------------------------------------
create policy "delegates read own record" on public.delegates
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "event team reads delegates" on public.delegates
  for select to authenticated
  using ((select public.has_role('event_team')));

create policy "event team reads portal actions" on public.portal_actions
  for select to authenticated
  using ((select public.has_role('event_team')));

create policy "people read tickets they may see" on public.tickets
  for select to authenticated
  using (public.can_see_ticket(id));

-- ---------------------------------------------------------------------------
-- Table grants (AD-8): reads under RLS only; writes only through functions
-- ---------------------------------------------------------------------------
revoke all on table public.delegates from public, anon, authenticated, service_role;
grant select on table public.delegates to authenticated, service_role;

revoke all on table public.portal_actions from public, anon, authenticated, service_role;
grant select on table public.portal_actions to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Function grants (AD-27)
-- ---------------------------------------------------------------------------
revoke execute on function public.can_see_ticket(uuid) from public, anon;
grant execute on function public.can_see_ticket(uuid) to authenticated;

revoke execute on function public.my_tickets(uuid) from public, anon;
grant execute on function public.my_tickets(uuid) to authenticated;

revoke execute on function public.record_portal_action(text, uuid) from public, anon;
grant execute on function public.record_portal_action(text, uuid) to authenticated;

revoke execute on function public.update_my_details(text, text, text, text, text) from public, anon;
grant execute on function public.update_my_details(text, text, text, text, text) to authenticated;

revoke execute on function public.split_buyer_name(text) from public, anon, authenticated, service_role;
revoke execute on function public.sync_delegate_link() from public, anon, authenticated, service_role;
revoke execute on function public.sync_buyer_delegate() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Backfill (one-off). Session-level so it holds whether or not the CLI wraps
-- this file in one transaction; reset straight after.
-- ---------------------------------------------------------------------------
set app.via_fn = 'on';

insert into public.delegates (email, first_name, last_name, phone)
select b.email, n.first_name, n.last_name, b.phone
  from (
    select distinct on (lower(btrim(o.buyer_email)))
           lower(btrim(o.buyer_email)) as email,
           o.buyer_name,
           nullif(btrim(o.buyer_phone), '') as phone
      from public.orders o
     where o.status = 'paid' and btrim(o.buyer_email) <> ''
     order by lower(btrim(o.buyer_email)), o.paid_at desc nulls last, o.created_at desc
  ) b
  cross join lateral public.split_buyer_name(b.buyer_name) n
on conflict (email) do nothing;

update public.delegates d
   set user_id = u.id, linked_at = now()
  from (
    select distinct on (lower(btrim(au.email))) au.id, lower(btrim(au.email)) as email
      from auth.users au
     where au.email_confirmed_at is not null and au.email is not null
     order by lower(btrim(au.email)), au.created_at
  ) u
 where d.email = u.email and d.user_id is null
   and not exists (select 1 from public.delegates d2 where d2.user_id = u.id);

reset app.via_fn;
