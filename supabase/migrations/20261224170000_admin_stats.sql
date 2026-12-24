-- Admin statistics: totals only, never any personal details. Safe to run more than once.
create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.';
  end if;
  return jsonb_build_object(
    'owners', (select count(*) from public.profiles where role = 'owner'),
    'vets', (select count(*) from public.profiles where role = 'vet' and approval_status = 'approved'),
    'shelters', (select count(*) from public.profiles where role = 'shelter' and approval_status = 'approved'),
    'pending', (select count(*) from public.profiles where approval_status = 'pending'),
    'pets', (select count(*) from public.pets where deleted_at is null),
    'appointments', (select count(*) from public.appointments),
    'appointments_open', (select count(*) from public.appointments where status in ('requested', 'confirmed')),
    'orders', (select count(*) from public.orders),
    'orders_sales', (select coalesce(sum(total), 0) from public.orders where status = 'completed'),
    'boarding', (select count(*) from public.boarding_requests),
    'boarding_open', (select count(*) from public.boarding_requests where status in ('requested', 'accepted')),
    'emergencies', (select count(*) from public.emergency_requests),
    'emergencies_accepted', (select count(*) from public.emergency_requests where status = 'accepted'),
    'messages', (select count(*) from public.messages),
    'products', (select count(*) from public.products),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d::date,
        'appointments', (select count(*) from public.appointments a where a.created_at::date = d::date),
        'orders', (select count(*) from public.orders o where o.created_at::date = d::date),
        'boarding', (select count(*) from public.boarding_requests b where b.created_at::date = d::date)
      ) order by d), '[]'::jsonb)
      from generate_series(current_date - 6, current_date, interval '1 day') d
    )
  );
end;
$$;
revoke execute on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
