-- One-off: make the first Afrilink admin (E01, AD-6). Run once per Supabase
-- project (staging, then production) in Dashboard -> SQL Editor, after the
-- E01 migration is applied. After this, admins grant every other role with
-- grant_role() (the console screens arrive with E06).
--
-- Before you run it:
--   1. The person must have signed in once at /account/sign-in on that
--      environment, so their account exists in auth.users.
--   2. Replace the placeholder email below with theirs.
--
-- It refuses to run while the placeholder is unchanged, when no confirmed
-- account exists, or when an admin already exists. The insert happens outside
-- grant_role on purpose (no admin exists yet to call it), so the audit trigger
-- records it with source = 'sql' (INV-11, OKR-4): that row is expected.

do $$
declare
  v_email  text := 'REPLACE-WITH-FIRST-ADMIN-EMAIL';
  v_user   uuid;
begin
  if v_email = 'REPLACE-WITH-FIRST-ADMIN-EMAIL' or position('@' in v_email) = 0 then
    raise exception 'EDIT_EMAIL_FIRST: replace REPLACE-WITH-FIRST-ADMIN-EMAIL with the first admin''s email address';
  end if;

  if exists (select 1 from public.user_roles where role = 'admin') then
    raise exception 'ADMIN_EXISTS: an admin already exists; ask them to grant the role with grant_role()';
  end if;

  -- Only an account whose owner has confirmed the email (a code entered at sign-in):
  -- anyone can create an unconfirmed account for an address they do not own
  select u.id into v_user from auth.users u
   where lower(u.email) = lower(trim(v_email)) and u.email_confirmed_at is not null;
  if v_user is null then
    raise exception 'USER_NOT_FOUND: no confirmed account with that email; sign in once at /account/sign-in first';
  end if;

  insert into public.user_roles (user_id, role) values (v_user, 'admin');
  raise notice 'Admin role granted. Sign out and in again to refresh the app_roles claim.';
end $$;
