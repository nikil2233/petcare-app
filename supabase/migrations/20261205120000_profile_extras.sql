alter table public.profiles
  add column phone_2 text,
  add column regular_vet text,
  add column home_lat double precision check (home_lat between -90 and 90),
  add column home_lng double precision check (home_lng between -180 and 180),
  add column emergency_consent boolean not null default false,
  add constraint home_location_both_or_none check ((home_lat is null) = (home_lng is null));

-- Let users edit only these new columns (never role or approval_status).
grant update (phone_2, regular_vet, home_lat, home_lng, emergency_consent)
  on public.profiles to authenticated;