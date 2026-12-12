-- Emergency v2
-- Anyone (a guest, or a signed-in owner) can report a hurt animal and choose a nearby clinic.
-- The animal can be a stray. The clinic gets only the details it needs, only for its own alerts.
-- This replaces the first emergency design (20261209120000), which was never used for real data.

-- 1. Clinics can say whether they treat stray animals ---------------------------
alter table public.clinics add column if not exists treats_strays boolean not null default true;
grant update (treats_strays) on public.clinics to authenticated;

create or replace view public.public_vets as
select c.id, c.name, c.description, c.address_line, c.city, c.district,
       c.phone, c.lat, c.lng, c.accepts_emergency, c.treats_strays
from public.clinics c
join public.profiles p on p.id = c.owner_id
where p.role = 'vet' and p.approval_status = 'approved';

-- 2. Guests use a temporary "anonymous" account. They get no profile row. -----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  chosen_role text;
  pet_name text := nullif(trim(meta #>> '{first_pet,name}'), '');
begin
  if coalesce(new.is_anonymous, false) then
    return new;
  end if;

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

  if chosen_role = 'owner' and pet_name is not null then
    insert into public.pets (owner_id, name, species, breed, age, allergies)
    values (
      new.id,
      pet_name,
      coalesce(nullif(trim(meta #>> '{first_pet,species}'), ''), 'Dog'),
      nullif(trim(meta #>> '{first_pet,breed}'), ''),
      case when meta #>> '{first_pet,age}' ~ '^[0-9]{1,2}$' then (meta #>> '{first_pet,age}')::int end,
      nullif(trim(meta #>> '{first_pet,allergies}'), '')
    );
  end if;

  return new;
end;
$$;

-- 3. Start again with the emergency table ---------------------------------------
drop function if exists public.request_emergency(double precision, double precision, bigint, text);
drop function if exists public.cancel_emergency(uuid);
drop function if exists public.vet_emergency_inbox();
drop function if exists public.respond_emergency(uuid, boolean);
drop table if exists public.emergency_requests;

create table public.emergency_requests (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
  kind text not null check (kind in ('stray', 'own_pet')),
  animal text not null check (animal in ('dog', 'cat', 'other')),
  pet_id bigint references public.pets (id) on delete set null,
  problems text[] not null default '{}'
    check (problems <@ array['vehicle', 'bleeding', 'cannot_move', 'poisoned', 'other']::text[]),
  note text check (char_length(note) <= 300),
  reporter_phone text not null check (reporter_phone ~ '^[0-9+ ()-]{7,20}$'),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  status text not null default 'sent'
    check (status in ('sent', 'accepted', 'declined', 'cancelled', 'no_response')),
  decline_reason text check (decline_reason in ('closed', 'no_vet', 'cannot_treat')),
  eta_minutes int check (eta_minutes between 1 and 240),
  on_my_way_at timestamptz,
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create index emergency_requests_reporter_idx on public.emergency_requests (reporter_id, created_at desc);
create index emergency_requests_clinic_idx on public.emergency_requests (clinic_id, created_at desc);

-- Whoever sent an alert can read it. Nobody writes directly: the functions below do it.
alter table public.emergency_requests enable row level security;

create policy "Reporters read own emergency requests"
  on public.emergency_requests for select
  to authenticated
  using (reporter_id = (select auth.uid()));

revoke all on public.emergency_requests from anon, authenticated;
grant select on public.emergency_requests to authenticated;

-- 4. Send an alert to a clinic the person chose ----------------------------------
create or replace function public.send_emergency(
  p_clinic_id bigint,
  p_kind text,
  p_animal text,
  p_problems text[],
  p_note text,
  p_phone text,
  p_lat double precision,
  p_lng double precision,
  p_pet_id bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clean_phone text := trim(p_phone);
  probs text[] := coalesce(p_problems, '{}');
  chosen_pet bigint := null;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Please try again.';
  end if;
  if p_kind not in ('stray', 'own_pet') then
    raise exception 'Unknown kind of report.';
  end if;
  if p_animal not in ('dog', 'cat', 'other') then
    raise exception 'Please choose the animal.';
  end if;
  if clean_phone is null or clean_phone !~ '^[0-9+ ()-]{7,20}$' then
    raise exception 'Please enter a phone number the clinic can call.';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Your location is not valid.';
  end if;
  if not (probs <@ array['vehicle', 'bleeding', 'cannot_move', 'poisoned', 'other']::text[]) then
    raise exception 'Unknown problem type.';
  end if;

  if p_kind = 'own_pet' then
    if not exists (select 1 from public.profiles where id = uid and role = 'owner') then
      raise exception 'Only signed-in owners can report their own pet.';
    end if;
    if p_pet_id is null or not exists (
      select 1 from public.pets where id = p_pet_id and owner_id = uid and deleted_at is null
    ) then
      raise exception 'Please choose one of your pets.';
    end if;
    chosen_pet := p_pet_id;
  end if;

  -- The clinic must be approved, take emergencies, and (for strays) treat strays.
  if not exists (
    select 1
      from public.clinics c
      join public.profiles p on p.id = c.owner_id
     where c.id = p_clinic_id
       and p.role = 'vet'
       and p.approval_status = 'approved'
       and c.accepts_emergency
       and (p_kind = 'own_pet' or c.treats_strays)
  ) then
    raise exception 'That clinic cannot take this emergency right now. Please choose another.';
  end if;

  -- A simple limit so nobody can flood the clinics.
  if (select count(*) from public.emergency_requests
       where reporter_id = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many alerts in the last hour. Please call a clinic directly.';
  end if;

  -- Choosing another clinic closes the alert that was still waiting.
  update public.emergency_requests
     set status = 'cancelled', responded_at = now()
   where reporter_id = uid and status = 'sent';

  insert into public.emergency_requests
    (reporter_id, clinic_id, kind, animal, pet_id, problems, note, reporter_phone, lat, lng)
  values
    (uid, p_clinic_id, p_kind, p_animal, chosen_pet, probs, nullif(trim(p_note), ''), clean_phone, p_lat, p_lng)
  returning id into new_id;

  return new_id;
end;
$$;

-- 5. The person cancels their alert ----------------------------------------------
create or replace function public.cancel_emergency(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.emergency_requests
     set status = 'cancelled', responded_at = now()
   where id = p_id and reporter_id = auth.uid() and status = 'sent';
end;
$$;

-- 6. The person tells the clinic they are on their way ---------------------------
create or replace function public.on_my_way(p_id uuid, p_minutes int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.emergency_requests
     set eta_minutes = greatest(1, least(240, coalesce(p_minutes, 15))),
         on_my_way_at = now()
   where id = p_id and reporter_id = auth.uid() and status = 'accepted';
end;
$$;

-- 7. The clinic's alert list ---------------------------------------------------------
create or replace function public.vet_emergency_inbox()
returns table (
  id uuid,
  created_at timestamptz,
  status text,
  decline_reason text,
  kind text,
  animal text,
  problems text[],
  note text,
  reporter_phone text,
  reporter_name text,
  lat double precision,
  lng double precision,
  eta_minutes int,
  on_my_way_at timestamptz,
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
         r.decline_reason, r.kind, r.animal, r.problems, r.note,
         r.reporter_phone, nullif(o.full_name, ''),
         r.lat, r.lng, r.eta_minutes, r.on_my_way_at,
         pe.name, pe.species, pe.breed, pe.age::text, pe.allergies, pe.current_medications
    from public.emergency_requests r
    join public.clinics c on c.id = r.clinic_id
    left join public.profiles o on o.id = r.reporter_id
    left join public.pets pe on pe.id = r.pet_id
   where c.owner_id = auth.uid()
     and r.created_at > now() - interval '24 hours'
   order by r.created_at desc
   limit 50;
$$;

-- 8. The clinic accepts or declines (with a reason) ---------------------------------
create or replace function public.respond_emergency(p_id uuid, p_accept boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed int;
begin
  if p_reason is not null and p_reason not in ('closed', 'no_vet', 'cannot_treat') then
    raise exception 'Unknown reason.';
  end if;

  update public.emergency_requests r
     set status = case when p_accept then 'accepted' else 'declined' end,
         decline_reason = case when p_accept then null else p_reason end,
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

-- 9. Who may call the functions ------------------------------------------------------
revoke all on function public.send_emergency(bigint, text, text, text[], text, text, double precision, double precision, bigint) from public, anon;
revoke all on function public.cancel_emergency(uuid) from public, anon;
revoke all on function public.on_my_way(uuid, int) from public, anon;
revoke all on function public.vet_emergency_inbox() from public, anon;
revoke all on function public.respond_emergency(uuid, boolean, text) from public, anon;
grant execute on function public.send_emergency(bigint, text, text, text[], text, text, double precision, double precision, bigint) to authenticated;
grant execute on function public.cancel_emergency(uuid) to authenticated;
grant execute on function public.on_my_way(uuid, int) to authenticated;
grant execute on function public.vet_emergency_inbox() to authenticated;
grant execute on function public.respond_emergency(uuid, boolean, text) to authenticated;
