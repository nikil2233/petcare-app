-- Boarding requests: an owner asks a shelter to board a pet between two dates.
-- The shelter accepts (if it still has space) or declines. The shelter sees the
-- pet's details only through the request. Written only through the functions
-- below. Safe to run more than once.

create table if not exists public.boarding_requests (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  shelter_id bigint not null references public.shelters (id) on delete cascade,
  shelter_name text not null,
  customer_name text not null default '',
  phone text not null,
  pet_id bigint references public.pets (id) on delete set null,
  pet_name text not null,
  pet_species text not null,
  pet_breed text,
  pet_age int,
  pet_allergies text,
  pet_medications text,
  pet_feeding text,
  pet_notes text,
  start_date date not null,
  end_date date not null,
  days int not null check (days between 1 and 60),
  price_per_day int,
  total int,
  note text check (char_length(note) <= 500),
  status text not null default 'requested'
    check (status in ('requested', 'accepted', 'declined', 'cancelled', 'completed')),
  decline_reason text check (decline_reason in ('full', 'closed', 'cannot_take', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boarding_dates_ordered check (end_date >= start_date)
);

create index if not exists boarding_owner_idx on public.boarding_requests (owner_id, created_at desc);
create index if not exists boarding_shelter_idx on public.boarding_requests (shelter_id, start_date);

alter table public.boarding_requests enable row level security;

drop policy if exists "Owners and their shelter read boarding requests" on public.boarding_requests;
create policy "Owners and their shelter read boarding requests"
  on public.boarding_requests for select to authenticated
  using (
    (select auth.uid()) = owner_id
    or exists (select 1 from public.shelters s
               where s.id = shelter_id and s.owner_id = (select auth.uid()))
  );

revoke all on public.boarding_requests from anon, authenticated;
grant select on public.boarding_requests to authenticated;

create or replace function public.request_boarding(
  p_shelter_id bigint,
  p_pet_id bigint,
  p_start date,
  p_end date,
  p_note text,
  p_phone text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  me record;
  shelter record;
  pet public.pets%rowtype;
  kind text;
  nights int;
  new_id bigint;
begin
  select id, role, full_name into me from public.profiles where id = uid;
  if me.id is null or me.role <> 'owner' then
    raise exception 'Only pet owners can request boarding.';
  end if;
  if p_pet_id is null then
    raise exception 'Choose the pet to board.';
  end if;
  if p_start is null or p_end is null or p_start < current_date or p_start > current_date + 180 then
    raise exception 'Choose a drop-off date from today up to 180 days ahead.';
  end if;
  if p_end < p_start then
    raise exception 'The pick-up date must be on or after the drop-off date.';
  end if;
  nights := greatest(p_end - p_start, 1);
  if nights > 60 then
    raise exception 'A stay can be up to 60 days.';
  end if;
  if char_length(trim(coalesce(p_phone, ''))) < 7 then
    raise exception 'Enter a phone number the shelter can call.';
  end if;
  if (select count(*) from public.boarding_requests
      where owner_id = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You have sent many requests in the last hour. Please try again later.';
  end if;

  select s.id, s.name, s.price_per_day, s.animals into shelter
  from public.shelters s
  join public.profiles p on p.id = s.owner_id
  where s.id = p_shelter_id and p.role = 'shelter' and p.approval_status = 'approved';
  if shelter.id is null then
    raise exception 'That shelter is not available.';
  end if;

  select * into pet from public.pets where id = p_pet_id and owner_id = uid and deleted_at is null;
  if pet.id is null then
    raise exception 'That pet was not found.';
  end if;

  kind := case when lower(trim(pet.species)) in ('dog', 'cat') then lower(trim(pet.species)) else 'other' end;
  if not (kind = any (shelter.animals)) then
    raise exception 'This shelter does not take that kind of animal.';
  end if;

  if exists (
    select 1 from public.boarding_requests b
    where b.pet_id = pet.id and b.status in ('requested', 'accepted')
      and b.start_date <= p_end and b.end_date >= p_start
  ) then
    raise exception 'This pet already has a boarding request for those dates.';
  end if;

  insert into public.boarding_requests
    (owner_id, shelter_id, shelter_name, customer_name, phone,
     pet_id, pet_name, pet_species, pet_breed, pet_age, pet_allergies, pet_medications,
     pet_feeding, pet_notes, start_date, end_date, days, price_per_day, total, note)
  values
    (uid, shelter.id, shelter.name, coalesce(me.full_name, ''), trim(p_phone),
     pet.id, pet.name, pet.species, pet.breed, pet.age, pet.allergies, pet.current_medications,
     pet.feeding_instructions, pet.medical_notes, p_start, p_end, nights, shelter.price_per_day,
     case when shelter.price_per_day is null then null else shelter.price_per_day * nights end,
     nullif(left(trim(coalesce(p_note, '')), 500), ''))
  returning id into new_id;

  return new_id;
end;
$$;

create or replace function public.cancel_boarding(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.boarding_requests
  set status = 'cancelled', updated_at = now()
  where id = p_id and owner_id = auth.uid() and status in ('requested', 'accepted');
  if not found then
    raise exception 'This request can no longer be cancelled. Please call the shelter.';
  end if;
end;
$$;

-- action: 'accept', 'decline' (needs p_reason), 'complete'
create or replace function public.respond_boarding(p_id bigint, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  req record;
  space int;
  busy int;
begin
  select b.id, b.status, b.start_date, b.end_date, b.shelter_id, s.capacity into req
  from public.boarding_requests b
  join public.shelters s on s.id = b.shelter_id
  where b.id = p_id and s.owner_id = auth.uid();
  if req.id is null then
    raise exception 'Request not found.';
  end if;

  if p_action = 'accept' then
    if req.status <> 'requested' then
      raise exception 'Only a new request can be accepted.';
    end if;
    space := req.capacity;
    if space is not null then
      select count(*) into busy
      from public.boarding_requests o
      where o.shelter_id = req.shelter_id and o.status = 'accepted' and o.id <> req.id
        and o.start_date <= req.end_date and o.end_date >= req.start_date;
      if busy >= space then
        raise exception 'You are already full on those dates (% of % spaces).', busy, space;
      end if;
    end if;
    update public.boarding_requests set status = 'accepted', updated_at = now() where id = p_id;
  elsif p_action = 'decline' then
    if req.status <> 'requested' then
      raise exception 'Only a new request can be declined.';
    end if;
    if coalesce(p_reason, '') not in ('full', 'closed', 'cannot_take', 'other') then
      raise exception 'Choose a reason.';
    end if;
    update public.boarding_requests
    set status = 'declined', decline_reason = p_reason, updated_at = now() where id = p_id;
  elsif p_action = 'complete' then
    if req.status <> 'accepted' then
      raise exception 'Only an accepted stay can be completed.';
    end if;
    update public.boarding_requests set status = 'completed', updated_at = now() where id = p_id;
  else
    raise exception 'Unknown action.';
  end if;
end;
$$;

revoke execute on function public.request_boarding(bigint, bigint, date, date, text, text) from public, anon;
revoke execute on function public.cancel_boarding(bigint) from public, anon;
revoke execute on function public.respond_boarding(bigint, text, text) from public, anon;
grant execute on function public.request_boarding(bigint, bigint, date, date, text, text) to authenticated;
grant execute on function public.cancel_boarding(bigint) to authenticated;
grant execute on function public.respond_boarding(bigint, text, text) to authenticated;
