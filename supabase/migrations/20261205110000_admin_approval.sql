-- Admin approval for vets, shelters and sellers.
-- This was first run by hand in the SQL Editor. It is saved here so a new database can be built
-- from the migration files alone. Every statement can be run again safely.

-- Is the person who is signed in an admin? (security definer so it can read profiles)
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
     where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- Admins can read the business accounts (never the owners).
drop policy if exists "Admins can read business profiles" on public.profiles;
create policy "Admins can read business profiles"
  on public.profiles for select
  to authenticated
  using (public.is_admin() and role <> 'owner');

-- Admins approve or reject a vet, shelter or seller.
create or replace function public.admin_set_approval(target uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.';
  end if;
  if new_status not in ('approved', 'rejected') then
    raise exception 'Status must be approved or rejected.';
  end if;

  update public.profiles
     set approval_status = new_status
   where id = target and role in ('vet', 'shelter', 'seller');

  if not found then
    raise exception 'No such business account.';
  end if;
end;
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.admin_set_approval(uuid, text) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_set_approval(uuid, text) to authenticated;
