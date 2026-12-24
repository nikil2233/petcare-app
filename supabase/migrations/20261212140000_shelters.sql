-- Shelters: one shelter profile per shelter account, a public list of approved
-- shelters, and a storage bucket for boarding photos. Safe to run more than once.

create table if not exists public.shelters (
  id bigint generated always as identity primary key,
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null default '',
  description text,
  address_line text,
  city text,
  district text,
  phone text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  capacity int check (capacity >= 0),
  price_per_day int check (price_per_day >= 0),   -- in LKR
  animals text[] not null default '{dog,cat}',
  facilities text[] not null default '{}',
  opening_hours text,
  photos text[] not null default '{}' check (cardinality(photos) <= 8),
  created_at timestamptz not null default now(),
  constraint shelter_location_both_or_none check ((lat is null) = (lng is null))
);

alter table public.shelters enable row level security;

drop policy if exists "Shelters read their own profile" on public.shelters;
create policy "Shelters read their own profile"
  on public.shelters for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Shelters update their own profile" on public.shelters;
create policy "Shelters update their own profile"
  on public.shelters for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- No insert policy: shelters are created only by the trigger below.
revoke all on public.shelters from anon, authenticated;
grant select on public.shelters to authenticated;
grant update (name, description, address_line, city, district, phone, lat, lng,
              capacity, price_per_day, animals, facilities, opening_hours, photos)
  on public.shelters to authenticated;

-- Create an empty shelter whenever a shelter profile is created.
create or replace function public.create_shelter_for_shelter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'shelter' then
    insert into public.shelters (owner_id, name, city, phone, capacity)
    values (new.id, coalesce(new.business_name, ''), new.city, new.phone, new.capacity);
  end if;
  return new;
end;
$$;

revoke execute on function public.create_shelter_for_shelter() from public, anon, authenticated;

drop trigger if exists on_shelter_profile_created on public.profiles;
create trigger on_shelter_profile_created
  after insert on public.profiles
  for each row execute function public.create_shelter_for_shelter();

-- Shelters that already exist get a shelter profile too.
insert into public.shelters (owner_id, name, city, phone, capacity)
select p.id, coalesce(p.business_name, ''), p.city, p.phone, p.capacity
from public.profiles p
where p.role = 'shelter'
  and not exists (select 1 from public.shelters s where s.owner_id = p.id);

-- The public list: approved shelters only, and only safe columns.
create or replace view public.public_shelters as
select s.id, s.name, s.description, s.address_line, s.city, s.district, s.phone,
       s.lat, s.lng, s.capacity, s.price_per_day, s.animals, s.facilities,
       s.opening_hours, s.photos
from public.shelters s
join public.profiles p on p.id = s.owner_id
where p.role = 'shelter' and p.approval_status = 'approved';

revoke all on public.public_shelters from public, anon, authenticated;
grant select on public.public_shelters to anon, authenticated;

-- Boarding photos: anyone can look, only the shelter can upload into its own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shelter-photos', 'shelter-photos', true, 3145728,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Shelters upload their own photos" on storage.objects;
create policy "Shelters upload their own photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'shelter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Shelters delete their own photos" on storage.objects;
create policy "Shelters delete their own photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'shelter-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
