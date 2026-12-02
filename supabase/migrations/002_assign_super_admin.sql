-- =====================================================================
-- SUPER ADMIN SETUP  (run ONCE, after 001_schema.sql)
--
-- 1. Supabase Dashboard -> Authentication -> Users -> "Add user" ->
--    create lukelabrador05@gmail.com with a strong password
--    (tick "Auto Confirm User").
-- 2. Run the statements below in the SQL editor.
--
-- The role is bound to the Supabase auth USER ID, not to the typed email.
-- Entering the email on the login page grants nothing by itself.
-- =====================================================================

-- Step A: show the user id Supabase created for the account.
select id as super_admin_user_id, email, created_at
from auth.users
where lower(email) = 'lukelabrador05@gmail.com';

-- Step B: assign the Super Admin role to that exact user id.
insert into public.profiles (id, full_name, email, role, is_active)
select id, 'Super Admin', lower(email), 'super_admin', true
from auth.users
where lower(email) = 'lukelabrador05@gmail.com'
on conflict (id) do update
  set role = 'super_admin', is_active = true;

-- Step C: verify — expect exactly one row with ids_match = true.
select p.id, p.email, p.role, p.is_active, (u.id = p.id) as ids_match
from public.profiles p
join auth.users u on u.id = p.id
where p.role = 'super_admin';
