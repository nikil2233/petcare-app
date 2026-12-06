-- One clinic per vet.
create table public.clinics (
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
  accepts_emergency boolean not null default true,
  created_at timestamptz not null default now(),
  constraint clinic_location_both_or_none check ((lat is null) = (lng is null))
);

alter table public.clinics enable row level security;

create policy "Vets read their own clinic"
  on public.clinics for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Vets update their own clinic"
  on public.clinics for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- No insert policy: clinics are created only by the trigger below.
revoke all on public.clinics from anon, authenticated;
grant select on public.clinics to authenticated;
grant update (name, description, address_line, city, district, phone, lat, lng, accepts_emergency)
  on public.clinics to authenticated;

-- Create an empty clinic whenever a vet profile is created.
create function public.create_clinic_for_vet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'vet' then
    insert into public.clinics (owner_id, name, city, phone)
    values (new.id, coalesce(new.business_name, ''), new.city, new.phone);
  end if;
  return new;
end;
$$;

revoke execute on function public.create_clinic_for_vet() from public, anon, authenticated;

create trigger on_vet_profile_created
  after insert on public.profiles
  for each row execute function public.create_clinic_for_vet();

-- Vets that already exist get a clinic too.
insert into public.clinics (owner_id, name, city, phone)
select p.id, coalesce(p.business_name, ''), p.city, p.phone
from public.profiles p
where p.role = 'vet'
  and not exists (select 1 from public.clinics c where c.owner_id = p.id);

-- The public list: approved vets only, and only safe columns.
create view public.public_vets as
select c.id, c.name, c.description, c.address_line, c.city, c.district,
       c.phone, c.lat, c.lng, c.accepts_emergency
from public.clinics c
join public.profiles p on p.id = c.owner_id
where p.role = 'vet' and p.approval_status = 'approved';

revoke all on public.public_vets from public, anon, authenticated;
grant select on public.public_vets to anon, authenticated;