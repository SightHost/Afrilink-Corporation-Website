-- ============================================================================
-- E01 roles (INV-7, INV-11, AD-6, AD-8, AD-20, AD-27; E01-REQ-06..08, 11, 12)
--
-- * user_roles: one row per (user, role, event). event_id is set only for
--   checkin_staff. Written only by grant_role / revoke_role (AD-6); a manual
--   edit is flagged `source = 'sql'` by audit_manual_edit (AD-20, OKR-4).
-- * has_role(role, event_id): the one role check for policies and functions.
--   Implications: admin passes event_team; event_team (and so admin) passes
--   checkin_staff for any event. finance stands alone.
-- * grant_role / revoke_role: admin only, audited in the same transaction,
--   no-op repeats change and write nothing. The last admin cannot be revoked.
-- * admin_ops_status(): outbox_status() for admins (the console job panel
--   reads it under RLS instead of the secret key).
-- * custom_access_token_hook: copies the role names into the `app_roles`
--   claim. Screen choice only; the database always reads the table.
-- * Staff read policies on user_roles, orders, tickets, audit_log; anon and
--   authenticated lose every write grant on the business tables (AD-8).
--
-- Error codes: FORBIDDEN, INVALID_ROLE, EVENT_REQUIRED, EVENT_NOT_ALLOWED,
-- EVENT_NOT_FOUND, USER_NOT_FOUND, LAST_ADMIN.
-- Forward-only; checked by supabase/tests/e01_*_test.sql (pgTAP).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('delegate', 'company_booker', 'event_team', 'finance', 'checkin_staff', 'admin')),
  event_id    bigint references public.events (id) on delete cascade,
  granted_at  timestamptz not null default now(),
  granted_by  uuid,
  constraint user_roles_event_scope check ((role = 'checkin_staff') = (event_id is not null)),
  constraint user_roles_unique unique nulls not distinct (user_id, role, event_id)
);

comment on table public.user_roles is
  'Roles per user (AD-6). event_id only for checkin_staff. Changed only by grant_role / revoke_role.';

create index user_roles_user_idx on public.user_roles (user_id);

alter table public.user_roles enable row level security;

create trigger user_roles_audit_manual_edit
  after insert or update or delete on public.user_roles
  for each row execute function public.audit_manual_edit();

-- ---------------------------------------------------------------------------
-- has_role: security definer so policies can read user_roles without
-- recursing through its own RLS. No session → false.
-- ---------------------------------------------------------------------------
create function public.has_role(p_role text, p_event_id bigint default null)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if p_role is null or p_role not in ('delegate', 'company_booker', 'event_team', 'finance', 'checkin_staff', 'admin') then
    raise exception 'INVALID_ROLE';
  end if;
  if v_uid is null then
    return false;
  end if;

  return exists (
    select 1
      from public.user_roles r
     where r.user_id = v_uid
       and case p_role
             when 'event_team' then r.role in ('event_team', 'admin')
             when 'checkin_staff' then r.role in ('event_team', 'admin')
                                   or (r.role = 'checkin_staff' and (p_event_id is null or r.event_id = p_event_id))
             else r.role = p_role
           end
  );
end $$;

-- ---------------------------------------------------------------------------
-- grant_role: admin only. Returns the role row id (the existing one on a
-- repeat, which changes nothing and writes no audit row).
-- ---------------------------------------------------------------------------
create function public.grant_role(p_user_id uuid, p_role text, p_event_id bigint default null)
returns uuid
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id uuid;
begin
  if not public.has_role('admin') then
    raise exception 'FORBIDDEN';
  end if;
  if p_role is null or p_role not in ('delegate', 'company_booker', 'event_team', 'finance', 'checkin_staff', 'admin') then
    raise exception 'INVALID_ROLE';
  end if;
  if p_role = 'checkin_staff' and p_event_id is null then
    raise exception 'EVENT_REQUIRED';
  end if;
  if p_role <> 'checkin_staff' and p_event_id is not null then
    raise exception 'EVENT_NOT_ALLOWED';
  end if;
  if p_event_id is not null and not exists (select 1 from public.events e where e.id = p_event_id) then
    raise exception 'EVENT_NOT_FOUND';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'USER_NOT_FOUND';
  end if;

  -- A repeat grant returns the existing row and writes nothing
  select r.id into v_id
    from public.user_roles r
   where r.user_id = p_user_id and r.role = p_role and r.event_id is not distinct from p_event_id;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.user_roles (user_id, role, event_id, granted_by)
  values (p_user_id, p_role, p_event_id, auth.uid())
  on conflict on constraint user_roles_unique do nothing
  returning id into v_id;

  if v_id is null then
    -- A concurrent grant won the race: same outcome as a repeat
    select r.id into v_id
      from public.user_roles r
     where r.user_id = p_user_id and r.role = p_role and r.event_id is not distinct from p_event_id;
    return v_id;
  end if;

  perform public.write_audit('grant_role', 'user_roles', v_id::text, array['user_id', 'role', 'event_id'], 'console');
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- revoke_role: admin only. Returns true when a row was removed; false (no
-- audit row) when the user did not hold the role. Admin rows are locked
-- first so two concurrent revokes cannot remove the last two admins.
-- ---------------------------------------------------------------------------
create function public.revoke_role(p_user_id uuid, p_role text, p_event_id bigint default null)
returns boolean
language plpgsql security definer
set search_path = ''
set app.via_fn = 'on'
as $$
declare
  v_id uuid;
begin
  if not public.has_role('admin') then
    raise exception 'FORBIDDEN';
  end if;
  if p_role is null or p_role not in ('delegate', 'company_booker', 'event_team', 'finance', 'checkin_staff', 'admin') then
    raise exception 'INVALID_ROLE';
  end if;

  if p_role = 'admin' then
    perform 1 from public.user_roles r where r.role = 'admin' order by r.id for update;
  end if;

  select r.id into v_id
    from public.user_roles r
   where r.user_id = p_user_id and r.role = p_role and r.event_id is not distinct from p_event_id
   for update;
  if v_id is null then
    return false;
  end if;

  if p_role = 'admin' and not exists (
    select 1 from public.user_roles r where r.role = 'admin' and r.id <> v_id
  ) then
    raise exception 'LAST_ADMIN';
  end if;

  delete from public.user_roles r where r.id = v_id;
  perform public.write_audit('revoke_role', 'user_roles', v_id::text, array['user_id', 'role', 'event_id'], 'console');
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- admin_ops_status: the console job panel (/api/admin/ops-status), admins
-- only. Counts and times, no personal data. outbox_status() itself stays
-- service_role-only; this definer function reaches it as its owner.
-- ---------------------------------------------------------------------------
create function public.admin_ops_status()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'FORBIDDEN';
  end if;
  return public.outbox_status();
end $$;

-- ---------------------------------------------------------------------------
-- custom_access_token_hook: Supabase Auth calls it before issuing a token
-- (supabase/config.jsonc `auth.hook.custom_access_token`). Adds
-- `app_roles`: the distinct role names, sorted, `[]` when none.
-- ---------------------------------------------------------------------------
create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_claims  jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  v_roles   jsonb;
begin
  select coalesce(jsonb_agg(distinct r.role order by r.role), '[]'::jsonb)
    into v_roles
    from public.user_roles r
   where r.user_id = nullif(event ->> 'user_id', '')::uuid;

  v_claims := jsonb_set(v_claims, '{app_roles}', v_roles);
  return jsonb_set(event, '{claims}', v_claims);
end $$;

-- ---------------------------------------------------------------------------
-- Policies (to authenticated only, so anon never evaluates has_role)
-- ---------------------------------------------------------------------------
create policy "users read own roles" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "admins read all roles" on public.user_roles
  for select to authenticated
  using ((select public.has_role('admin')));

create policy "finance and event team read orders" on public.orders
  for select to authenticated
  using ((select public.has_role('finance')) or (select public.has_role('event_team')));

create policy "finance and event team read tickets" on public.tickets
  for select to authenticated
  using ((select public.has_role('finance')) or (select public.has_role('event_team')));

create policy "admins read audit log" on public.audit_log
  for select to authenticated
  using ((select public.has_role('admin')));

-- ---------------------------------------------------------------------------
-- Table grants (AD-8): no writes for anon or authenticated on any business
-- table; reads where a policy exists.
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate on table
  public.events, public.ticket_types, public.orders, public.tickets, public.event_media,
  public.user_roles, public.email_outbox, public.job_heartbeats
  from anon, authenticated;

revoke all on table public.user_roles from public, anon, authenticated, service_role;
grant select on table public.user_roles to authenticated, service_role;

grant select on table public.orders, public.tickets, public.audit_log to authenticated;

-- ---------------------------------------------------------------------------
-- Function grants (AD-27)
-- ---------------------------------------------------------------------------
revoke execute on function public.has_role(text, bigint) from public, anon;
grant execute on function public.has_role(text, bigint) to authenticated, service_role;

revoke execute on function public.grant_role(uuid, text, bigint) from public, anon;
grant execute on function public.grant_role(uuid, text, bigint) to authenticated;

revoke execute on function public.revoke_role(uuid, text, bigint) from public, anon;
grant execute on function public.revoke_role(uuid, text, bigint) to authenticated;

revoke execute on function public.admin_ops_status() from public, anon;
grant execute on function public.admin_ops_status() to authenticated;

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
