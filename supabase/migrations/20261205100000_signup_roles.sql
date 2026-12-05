-- Signup with roles: owner, vet, shelter, seller.
-- Vets, shelters and sellers start as 'pending' until an admin approves them.

-- 1. New columns on profiles.
alter table public.profiles
  add column approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected')),
  add column business_name text,
  add column license_number text,
  add column capacity int check (capacity >= 0);

-- Existing users keep 'approved'. Users still cannot edit these new columns
-- (the earlier column-level grant on profiles does not include them).

-- 2. Replace the signup trigger function.
-- The role comes from the signup form, but only these four roles are accepted.
-- Anything else (including 'admin' or 'staff') becomes 'owner'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  chosen_role text;
begin
  chosen_role := case
    when meta ->> 'role' in ('owner', 'vet', 'shelter', 'seller') then meta ->> 'role'
    else 'owner'
  end;

  insert into public.profiles
    (id, full_name, phone, role, city, approval_status, business_name, license_number, capacity)
  values (
    new.id,
    coalesce(meta ->> 'full_name', ''),
    nullif(trim(meta ->> 'phone'), ''),
    chosen_role,
    nullif(trim(meta ->> 'city'), ''),
    case when chosen_role = 'owner' then 'approved' else 'pending' end,
    nullif(trim(meta ->> 'business_name'), ''),
    nullif(trim(meta ->> 'license_number'), ''),
    case when meta ->> 'capacity' ~ '^[0-9]{1,4}$' then (meta ->> 'capacity')::int end
  );
  return new;
end;
$$;
