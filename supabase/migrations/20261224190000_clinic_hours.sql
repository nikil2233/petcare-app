-- Clinic opening hours. Stored as JSON: {"mon": ["09:00","17:00"], "sun": null, ...}
-- A day that is missing or null means closed. Times are Sri Lanka time. Safe to run again.

create or replace function public.valid_opening_hours(h jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
begin
  if h is null then return true; end if;
  if jsonb_typeof(h) <> 'object' then return false; end if;
  for k, v in select * from jsonb_each(h) loop
    if k not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') then return false; end if;
    if jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2 then return false; end if;
    if (v ->> 0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (v ->> 1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      return false;
    end if;
    if (v ->> 0) >= (v ->> 1) then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.clinics add column if not exists opening_hours jsonb;
alter table public.clinics drop constraint if exists clinic_hours_valid;
alter table public.clinics add constraint clinic_hours_valid check (public.valid_opening_hours(opening_hours));

grant update (opening_hours) on public.clinics to authenticated;

create or replace view public.public_vets as
select c.id, c.name, c.description, c.address_line, c.city, c.district,
       c.phone, c.lat, c.lng, c.accepts_emergency, c.treats_strays, c.opening_hours
from public.clinics c
join public.profiles p on p.id = c.owner_id
where p.role = 'vet' and p.approval_status = 'approved';
