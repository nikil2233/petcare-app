-- Profiles and pets, with Row Level Security (RLS).

-- 1. Profiles: one row per signed-up user (the id matches Supabase Auth).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  role text not null default 'owner'
    check (role in ('owner', 'vet', 'shelter', 'seller', 'staff', 'admin')),
  address_line text,
  city text,
  district text,
  emergency_contact_name text,
  emergency_contact_phone text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Users can change ONLY these columns. They can never change their own role.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone, address_line, city, district,
              emergency_contact_name, emergency_contact_phone)
  on public.profiles to authenticated;

-- 2. When someone signs up, create their profile automatically. The role is always 'owner'.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3. Pets: each pet belongs to one owner.
create table public.pets (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  species text not null check (length(trim(species)) > 0),
  breed text,
  age int check (age >= 0),
  gender text not null default 'unknown' check (gender in ('male', 'female', 'unknown')),
  color text,
  weight_kg numeric(5, 2) check (weight_kg > 0),
  is_neutered boolean,
  allergies text,
  current_medications text,
  medical_notes text,
  feeding_instructions text,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index pets_owner_idx on public.pets (owner_id) where deleted_at is null;

alter table public.pets enable row level security;

create policy "Owners can read their own pets"
  on public.pets for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Owners can add their own pets"
  on public.pets for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Owners can edit their own pets"
  on public.pets for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- No delete policy on purpose: "removing" a pet means setting deleted_at, so history stays.
revoke all on public.pets from anon, authenticated;
grant select, insert, update on public.pets to authenticated;