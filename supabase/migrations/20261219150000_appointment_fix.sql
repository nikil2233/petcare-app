-- Fix: booking without choosing a pet failed with 'record "pet" is not assigned yet'.
-- The pet is now a full row variable, which is empty (null) when no pet is chosen.
-- Safe to run more than once.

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
  pet public.pets%rowtype;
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
    select * into pet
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

revoke execute on function public.request_appointment(bigint, bigint, text, text, date, text, text) from public, anon;
grant execute on function public.request_appointment(bigint, bigint, text, text, date, text, text) to authenticated;
