-- Bootstrap the two initial production administrators for Ntamba Main Farm.
--
-- This migration is intentionally idempotent. It is safe to run after the
-- same memberships were created manually in the Supabase SQL editor.
-- Authentication users must already exist; invitations remain an Auth concern.

begin;

insert into public.profiles (id, display_name, email, is_active)
select
  u.id,
  coalesce(
    nullif(u.raw_user_meta_data ->> 'display_name', ''),
    split_part(coalesce(u.email, 'user'), '@', 1)
  ),
  lower(u.email),
  true
from auth.users u
where lower(u.email) in ('inquires@ntamba.co.ug', 'omule@ntamba.co.ug')
on conflict (id) do update
set email = excluded.email,
    is_active = true,
    updated_at = now();

insert into public.memberships (
  organization_id,
  farm_id,
  user_id,
  role,
  is_active
)
select
  '10000000-0000-4000-8000-000000000001'::uuid,
  '20000000-0000-4000-8000-000000000001'::uuid,
  u.id,
  'ceo'::public.app_role,
  true
from auth.users u
where lower(u.email) = 'inquires@ntamba.co.ug'
on conflict (organization_id, farm_id, user_id, role) do update
set is_active = true;

insert into public.memberships (
  organization_id,
  farm_id,
  user_id,
  role,
  is_active
)
select
  '10000000-0000-4000-8000-000000000001'::uuid,
  '20000000-0000-4000-8000-000000000001'::uuid,
  u.id,
  'administrator'::public.app_role,
  true
from auth.users u
where lower(u.email) = 'omule@ntamba.co.ug'
on conflict (organization_id, farm_id, user_id, role) do update
set is_active = true;

commit;
