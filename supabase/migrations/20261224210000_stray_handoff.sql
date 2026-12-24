-- Stray handoff: a clinic that accepted a stray animal asks a shelter to take it over.
-- The shelter accepts or declines. Written only through the functions below.
-- Safe to run more than once.

create table if not exists public.stray_handoffs (
  id bigint generated always as identity primary key,
  emergency_id uuid references public.emergency_requests (id) on delete set null,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
  clinic_name text not null,
  clinic_phone text,
  shelter_id bigint not null references public.shelters (id) on delete cascade,
  shelter_name text not null,
  animal text not null check (animal in ('dog', 'cat', 'other')),
  problems text[] not null default '{}',
  alert_note text,
  note text check (char_length(note) <= 400),
  status text not null default 'requested'
    check (status in ('requested', 'accepted', 'declined', 'cancelled', 'completed')),
  decline_reason text check (decline_reason in ('full', 'cannot_take', 'too_far', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists handoff_clinic_idx on public.stray_handoffs (clinic_id, created_at desc);
create index if not exists handoff_shelter_idx on public.stray_handoffs (shelter_id, created_at desc);
-- Only one live handoff per alert.
create unique index if not exists handoff_one_open_idx on public.stray_handoffs (emergency_id)
  where status in ('requested', 'accepted');

alter table public.stray_handoffs enable row level security;
drop policy if exists "Clinic and shelter read their handoffs" on public.stray_handoffs;
create policy "Clinic and shelter read their handoffs"
  on public.stray_handoffs for select to authenticated
  using (
    exists (select 1 from public.clinics c where c.id = clinic_id and c.owner_id = (select auth.uid()))
    or exists (select 1 from public.shelters s where s.id = shelter_id and s.owner_id = (select auth.uid()))
  );
revoke all on public.stray_handoffs from anon, authenticated;
grant select on public.stray_handoffs to authenticated;

create or replace function public.request_handoff(p_emergency uuid, p_shelter bigint, p_note text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  clinic record;
  alert record;
  shelter record;
  new_id bigint;
begin
  select c.id, c.name, c.phone into clinic
  from public.clinics c join public.profiles p on p.id = c.owner_id
  where c.owner_id = uid and p.role = 'vet' and p.approval_status = 'approved';
  if clinic.id is null then
    raise exception 'Only approved vet clinics can hand over animals.';
  end if;

  select e.id, e.animal, e.problems, e.note, e.kind, e.status into alert
  from public.emergency_requests e where e.id = p_emergency and e.clinic_id = clinic.id;
  if alert.id is null then raise exception 'Alert not found.'; end if;
  if alert.kind <> 'stray' then raise exception 'Only stray animals can be handed over.'; end if;
  if alert.status <> 'accepted' then raise exception 'You can hand over an animal after you accepted its alert.'; end if;

  select s.id, s.name, s.animals into shelter
  from public.shelters s join public.profiles p on p.id = s.owner_id
  where s.id = p_shelter and p.role = 'shelter' and p.approval_status = 'approved';
  if shelter.id is null then raise exception 'That shelter is not available.'; end if;
  if not (alert.animal = any (shelter.animals)) then
    raise exception 'That shelter does not take this kind of animal.';
  end if;

  if exists (select 1 from public.stray_handoffs h
             where h.emergency_id = alert.id and h.status in ('requested', 'accepted')) then
    raise exception 'This animal already has a handover in progress.';
  end if;
  if (select count(*) from public.stray_handoffs
      where clinic_id = clinic.id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Many handovers sent in the last hour. Please try again later.';
  end if;

  insert into public.stray_handoffs
    (emergency_id, clinic_id, clinic_name, clinic_phone, shelter_id, shelter_name,
     animal, problems, alert_note, note)
  values
    (alert.id, clinic.id, clinic.name, clinic.phone, shelter.id, shelter.name,
     alert.animal, alert.problems, alert.note, nullif(left(trim(coalesce(p_note, '')), 400), ''))
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.cancel_handoff(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.stray_handoffs h set status = 'cancelled', updated_at = now()
  from public.clinics c
  where h.id = p_id and c.id = h.clinic_id and c.owner_id = auth.uid() and h.status in ('requested', 'accepted');
  if not found then
    raise exception 'This handover can no longer be cancelled.';
  end if;
end;
$$;

-- action: 'accept', 'decline' (needs reason), 'complete' (the animal arrived)
create or replace function public.respond_handoff(p_id bigint, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  h record;
begin
  select x.id, x.status into h
  from public.stray_handoffs x join public.shelters s on s.id = x.shelter_id
  where x.id = p_id and s.owner_id = auth.uid();
  if h.id is null then raise exception 'Handover not found.'; end if;

  if p_action = 'accept' then
    if h.status <> 'requested' then raise exception 'Only a new request can be accepted.'; end if;
    update public.stray_handoffs set status = 'accepted', updated_at = now() where id = p_id;
  elsif p_action = 'decline' then
    if h.status <> 'requested' then raise exception 'Only a new request can be declined.'; end if;
    if coalesce(p_reason, '') not in ('full', 'cannot_take', 'too_far', 'other') then
      raise exception 'Choose a reason.';
    end if;
    update public.stray_handoffs set status = 'declined', decline_reason = p_reason, updated_at = now() where id = p_id;
  elsif p_action = 'complete' then
    if h.status <> 'accepted' then raise exception 'Only an accepted handover can be completed.'; end if;
    update public.stray_handoffs set status = 'completed', updated_at = now() where id = p_id;
  else
    raise exception 'Unknown action.';
  end if;
end;
$$;

-- Notifications ------------------------------------------------------------
create or replace function public.trg_notify_handoff()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  clinic_owner uuid;
  shelter_owner uuid;
begin
  select owner_id into clinic_owner from public.clinics where id = new.clinic_id;
  select owner_id into shelter_owner from public.shelters where id = new.shelter_id;
  if tg_op = 'INSERT' then
    perform public.notify(shelter_owner, 'Stray animal handover',
      new.clinic_name || ' asks you to take a stray ' || new.animal || '.', null);
  elsif new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform public.notify(clinic_owner, 'Handover accepted', new.shelter_name || ' will take the animal.', null);
    elsif new.status = 'declined' then
      perform public.notify(clinic_owner, 'Handover declined', new.shelter_name || ' could not take the animal.', null);
    elsif new.status = 'cancelled' then
      perform public.notify(shelter_owner, 'Handover cancelled', new.clinic_name || ' cancelled a handover.', null);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists notify_handoff on public.stray_handoffs;
create trigger notify_handoff after insert or update of status on public.stray_handoffs
  for each row execute function public.trg_notify_handoff();

revoke execute on function public.request_handoff(uuid, bigint, text) from public, anon;
revoke execute on function public.cancel_handoff(bigint) from public, anon;
revoke execute on function public.respond_handoff(bigint, text, text) from public, anon;
grant execute on function public.request_handoff(uuid, bigint, text) to authenticated;
grant execute on function public.cancel_handoff(bigint) to authenticated;
grant execute on function public.respond_handoff(bigint, text, text) to authenticated;
