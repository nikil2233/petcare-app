-- Vet appointments. An owner asks for a day and part of the day; the clinic
-- confirms an exact time or declines. The clinic sees the pet's details only
-- through the appointment. Written only through the functions below.
-- Safe to run more than once.

create table if not exists public.appointments (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
  clinic_name text not null,
  customer_name text not null default '',
  phone text not null,
  pet_id bigint references public.pets (id) on delete set null,
  pet_name text,
  pet_species text,
  pet_breed text,
  pet_age int,
  pet_allergies text,
  pet_medications text,
  reason text not null check (reason in ('checkup', 'vaccination', 'sick', 'grooming', 'other')),
  note text check (char_length(note) <= 500),
  wanted_date date not null,
  wanted_slot text not null check (wanted_slot in ('morning', 'afternoon', 'evening')),
  status text not null default 'requested'
    check (status in ('requested', 'confirmed', 'declined', 'cancelled', 'completed')),
  scheduled_at timestamptz,
  decline_reason text check (decline_reason in ('fully_booked', 'closed', 'cannot_treat', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists appointments_owner_idx on public.appointments (owner_id, created_at desc);
create index if not exists appointments_clinic_idx on public.appointments (clinic_id, wanted_date);

alter table public.appointments enable row level security;

drop policy if exists "Owners and their clinic read appointments" on public.appointments;
create policy "Owners and their clinic read appointments"
  on public.appointments for select to authenticated
  using (
    (select auth.uid()) = owner_id
    or exists (select 1 from public.clinics c
               where c.id = clinic_id and c.owner_id = (select auth.uid()))
  );

revoke all on public.appointments from anon, authenticated;
grant select on public.appointments to authenticated;

create or replace function public.request_appointment(
  p_clinic_id bigint,
  p_pet_id bigint,
  p_reason text,
  p_note text,
  p_date date,
  p_slot text,
  p_phone text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  me record;
  clinic record;
  pet record;
  new_id bigint;
begin
  select id, role, full_name into me from public.profiles where id = uid;
  if me.id is null or me.role <> 'owner' then
    raise exception 'Only pet owners can book appointments.';
  end if;
  if p_reason not in ('checkup', 'vaccination', 'sick', 'grooming', 'other') then
    raise exception 'Choose a reason for the visit.';
  end if;
  if p_slot not in ('morning', 'afternoon', 'evening') then
    raise exception 'Choose morning, afternoon or evening.';
  end if;
  if p_date is null or p_date < current_date or p_date > current_date + 90 then
    raise exception 'Choose a date from today up to 90 days ahead.';
  end if;
  if char_length(trim(coalesce(p_phone, ''))) < 7 then
    raise exception 'Enter a phone number the clinic can call.';
  end if;
  if (select count(*) from public.appointments
      where owner_id = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You have sent many requests in the last hour. Please try again later.';
  end if;
  if (select count(*) from public.appointments
      where owner_id = uid and status in ('requested', 'confirmed')) >= 20 then
    raise exception 'You already have 20 open appointments. Cancel one first.';
  end if;

  select c.id, c.name into clinic
  from public.clinics c
  join public.profiles p on p.id = c.owner_id
  where c.id = p_clinic_id and p.role = 'vet' and p.approval_status = 'approved';
  if clinic.id is null then
    raise exception 'That clinic is not available.';
  end if;

  if p_pet_id is not null then
    select id, name, species, breed, age, allergies, current_medications into pet
    from public.pets
    where id = p_pet_id and owner_id = uid and deleted_at is null;
    if pet.id is null then
      raise exception 'That pet was not found.';
    end if;
  end if;

  insert into public.appointments
    (owner_id, clinic_id, clinic_name, customer_name, phone,
     pet_id, pet_name, pet_species, pet_breed, pet_age, pet_allergies, pet_medications,
     reason, note, wanted_date, wanted_slot)
  values
    (uid, clinic.id, clinic.name, coalesce(me.full_name, ''), trim(p_phone),
     pet.id, pet.name, pet.species, pet.breed, pet.age, pet.allergies, pet.current_medications,
     p_reason, nullif(left(trim(coalesce(p_note, '')), 500), ''), p_date, p_slot)
  returning id into new_id;

  return new_id;
end;
$$;

create or replace function public.cancel_appointment(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.appointments
  set status = 'cancelled', updated_at = now()
  where id = p_id and owner_id = auth.uid() and status in ('requested', 'confirmed');
  if not found then
    raise exception 'This appointment can no longer be cancelled. Please call the clinic.';
  end if;
end;
$$;

-- action: 'confirm' (needs p_scheduled_at), 'decline' (needs p_reason), 'complete'
create or replace function public.respond_appointment(
  p_id bigint,
  p_action text,
  p_scheduled_at timestamptz default null,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  select a.status into current_status
  from public.appointments a
  join public.clinics c on c.id = a.clinic_id
  where a.id = p_id and c.owner_id = auth.uid();
  if current_status is null then
    raise exception 'Appointment not found.';
  end if;

  if p_action = 'confirm' then
    if current_status <> 'requested' then
      raise exception 'Only a new request can be confirmed.';
    end if;
    if p_scheduled_at is null or p_scheduled_at < now() - interval '1 hour' then
      raise exception 'Choose a time in the future.';
    end if;
    update public.appointments
    set status = 'confirmed', scheduled_at = p_scheduled_at, updated_at = now()
    where id = p_id;
  elsif p_action = 'decline' then
    if current_status <> 'requested' then
      raise exception 'Only a new request can be declined.';
    end if;
    if coalesce(p_reason, '') not in ('fully_booked', 'closed', 'cannot_treat', 'other') then
      raise exception 'Choose a reason.';
    end if;
    update public.appointments
    set status = 'declined', decline_reason = p_reason, updated_at = now()
    where id = p_id;
  elsif p_action = 'complete' then
    if current_status <> 'confirmed' then
      raise exception 'Only a confirmed appointment can be completed.';
    end if;
    update public.appointments
    set status = 'completed', updated_at = now()
    where id = p_id;
  else
    raise exception 'Unknown action.';
  end if;
end;
$$;

revoke execute on function public.request_appointment(bigint, bigint, text, text, date, text, text) from public, anon;
revoke execute on function public.cancel_appointment(bigint) from public, anon;
revoke execute on function public.respond_appointment(bigint, text, timestamptz, text) from public, anon;
grant execute on function public.request_appointment(bigint, bigint, text, text, date, text, text) to authenticated;
grant execute on function public.cancel_appointment(bigint) to authenticated;
grant execute on function public.respond_appointment(bigint, text, timestamptz, text) to authenticated;
