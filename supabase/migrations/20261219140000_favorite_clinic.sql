-- An owner can pin one favourite vet clinic. It is set only through the
-- function below, so only an approved vet's clinic can be chosen.
-- Safe to run more than once.

alter table public.profiles
  add column if not exists favorite_clinic_id bigint
  references public.clinics (id) on delete set null;

create or replace function public.set_favorite_clinic(p_clinic_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if not exists (select 1 from public.profiles where id = uid and role = 'owner') then
    raise exception 'Only pet owners can choose a favourite vet.';
  end if;
  if p_clinic_id is not null and not exists (
    select 1
    from public.clinics c
    join public.profiles p on p.id = c.owner_id
    where c.id = p_clinic_id and p.role = 'vet' and p.approval_status = 'approved'
  ) then
    raise exception 'That clinic is not available.';
  end if;
  update public.profiles set favorite_clinic_id = p_clinic_id where id = uid;
end;
$$;

revoke execute on function public.set_favorite_clinic(bigint) from public, anon;
grant execute on function public.set_favorite_clinic(bigint) to authenticated;
