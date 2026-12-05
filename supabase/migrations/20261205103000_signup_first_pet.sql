-- Signup can also create the owner's first pet (optional), in the same step.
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
