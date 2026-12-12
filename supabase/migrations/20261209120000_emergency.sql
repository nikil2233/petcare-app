-- Emergency requests
-- One tap by an owner sends an alert to the nearest approved clinic that takes emergencies.
-- Privacy: the clinic sees the owner's name, phone and pet details ONLY for requests sent to it.

-- 1. The table ---------------------------------------------------------------
create table public.emergency_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
  pet_id bigint references public.pets (id) on delete set null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  note text check (char_length(note) <= 500),
  status text not null default 'sent'
    check (status in ('sent', 'accepted', 'declined', 'cancelled', 'no_response')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create index emergency_requests_owner_idx on public.emergency_requests (owner_id, created_at desc);
create index emergency_requests_clinic_idx on public.emergency_requests (clinic_id, created_at desc);

-- 2. Row Level Security --------------------------------------------------------
-- Owners can read their own requests. Nobody can insert, update or delete directly:
-- every change goes through the functions below, which check the rules.
alter table public.emergency_requests enable row level security;

create policy "Owners read own emergency requests"
  on public.emergency_requests for select
  to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.emergency_requests from anon, authenticated;
grant select on public.emergency_requests to authenticated;

-- 3. Owner: send an emergency alert -------------------------------------------
create or replace function public.request_emergency(
  p_lat double precision,
  p_lng double precision,
  p_pet_id bigint default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  chosen bigint;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Please sign in first.';
  end if;
  if not exists (select 1 from public.profiles where id = uid and role = 'owner') then
    raise exception 'Only pet owners can send emergency alerts.';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Your location is not valid.';
  end if;
  if p_pet_id is not null and not exists (
    select 1 from public.pets where id = p_pet_id and owner_id = uid and deleted_at is null
  ) then
    raise exception 'That pet is not on your account.';
  end if;

  -- Alerts nobody answered within 5 minutes are closed.
  update public.emergency_requests
     set status = 'no_response'
   where owner_id = uid and status = 'sent' and created_at < now() - interval '5 minutes';

  if exists (select 1 from public.emergency_requests where owner_id = uid and status = 'sent') then
    raise exception 'You already have an alert waiting for a reply.';
  end if;

  -- Nearest approved clinic that takes emergencies and shared its location,
  -- skipping clinics that already declined or did not answer in the last 30 minutes.
  select c.id into chosen
    from public.clinics c
    join public.profiles p on p.id = c.owner_id
   where p.role = 'vet'
     and p.approval_status = 'approved'
     and c.accepts_emergency
     and c.lat is not null and c.lng is not null
     and not exists (
       select 1 from public.emergency_requests r
        where r.owner_id = uid
          and r.clinic_id = c.id
          and r.status in ('declined', 'no_response')
          and r.created_at > now() - interval '30 minutes'
     )
   order by 6371 * 2 * asin(sqrt(least(1.0,
              power(sin(radians(c.lat - p_lat) / 2), 2)
              + cos(radians(p_lat)) * cos(radians(c.lat))
                * power(sin(radians(c.lng - p_lng) / 2), 2)))) asc
   limit 1;

  if chosen is null then
    raise exception 'No clinic that takes emergencies is available right now. Please call a vet directly.';
  end if;

  insert into public.emergency_requests (owner_id, clinic_id, pet_id, lat, lng, note)
  values (uid, chosen, p_pet_id, p_lat, p_lng, nullif(trim(p_note), ''))
  returning id into new_id;

  return new_id;
end;
$$;

-- 4. Owner: cancel an alert that is still waiting ------------------------------
create or replace function public.cancel_emergency(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.emergency_requests
     set status = 'cancelled', responded_at = now()
   where id = p_id and owner_id = auth.uid() and status = 'sent';
end;
$$;

-- 5. Vet: the alerts sent to my clinic -----------------------------------------
create or replace function public.vet_emergency_inbox()
returns table (
  id uuid,
  created_at timestamptz,
  status text,
  note text,
  lat double precision,
  lng double precision,
  owner_name text,
  owner_phone text,
  pet_name text,
  pet_species text,
  pet_breed text,
  pet_age text,
  pet_allergies text,
  pet_medications text
)
language sql
security definer
set search_path = ''
stable
as $$
  select r.id, r.created_at,
         case when r.status = 'sent' and r.created_at < now() - interval '5 minutes'
              then 'no_response' else r.status end,
         r.note, r.lat, r.lng,
         o.full_name, o.phone,
         pe.name, pe.species, pe.breed, pe.age::text, pe.allergies, pe.current_medications
    from public.emergency_requests r
    join public.clinics c on c.id = r.clinic_id
    join public.profiles o on o.id = r.owner_id
    left join public.pets pe on pe.id = r.pet_id
   where c.owner_id = auth.uid()
     and r.created_at > now() - interval '24 hours'
   order by r.created_at desc
   limit 50;
$$;

-- 6. Vet: accept or decline an alert -------------------------------------------
create or replace function public.respond_emergency(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed int;
begin
  update public.emergency_requests r
     set status = case when p_accept then 'accepted' else 'declined' end,
         responded_at = now()
   where r.id = p_id
     and r.status = 'sent'
     and r.created_at > now() - interval '5 minutes'
     and r.clinic_id in (select c.id from public.clinics c where c.owner_id = auth.uid());
  get diagnostics changed = row_count;
  if changed = 0 then
    raise exception 'This alert is no longer open.';
  end if;
end;
$$;

-- 7. Who may call the functions -------------------------------------------------
revoke all on function public.request_emergency(double precision, double precision, bigint, text) from public, anon;
revoke all on function public.cancel_emergency(uuid) from public, anon;
revoke all on function public.vet_emergency_inbox() from public, anon;
revoke all on function public.respond_emergency(uuid, boolean) from public, anon;
grant execute on function public.request_emergency(double precision, double precision, bigint, text) to authenticated;
grant execute on function public.cancel_emergency(uuid) to authenticated;
grant execute on function public.vet_emergency_inbox() to authenticated;
grant execute on function public.respond_emergency(uuid, boolean) to authenticated;
