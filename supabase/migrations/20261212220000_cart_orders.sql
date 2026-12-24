-- Wishlist, cart and orders for clinic products.
-- Owners keep a wishlist and a cart. Checkout creates one order per clinic
-- (pay when you receive or collect). Clinics accept, prepare and complete orders.
-- Orders are written only through the functions below. Safe to run more than once.

-- ---------- Wishlist ----------
create table if not exists public.wishlist_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id bigint not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.wishlist_items enable row level security;

drop policy if exists "Owners read their wishlist" on public.wishlist_items;
create policy "Owners read their wishlist"
  on public.wishlist_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners add to their wishlist" on public.wishlist_items;
create policy "Owners add to their wishlist"
  on public.wishlist_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner')
    and (select count(*) from public.wishlist_items w where w.user_id = (select auth.uid())) < 100
  );

drop policy if exists "Owners remove from their wishlist" on public.wishlist_items;
create policy "Owners remove from their wishlist"
  on public.wishlist_items for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.wishlist_items from anon, authenticated;
grant select, delete on public.wishlist_items to authenticated;
grant insert (user_id, product_id) on public.wishlist_items to authenticated;

-- ---------- Cart ----------
create table if not exists public.cart_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id bigint not null references public.products (id) on delete cascade,
  quantity int not null default 1 check (quantity between 1 and 20),
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.cart_items enable row level security;

drop policy if exists "Owners read their cart" on public.cart_items;
create policy "Owners read their cart"
  on public.cart_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Owners add to their cart" on public.cart_items;
create policy "Owners add to their cart"
  on public.cart_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner')
    and (select count(*) from public.cart_items c where c.user_id = (select auth.uid())) < 50
  );

drop policy if exists "Owners change their cart" on public.cart_items;
create policy "Owners change their cart"
  on public.cart_items for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners remove from their cart" on public.cart_items;
create policy "Owners remove from their cart"
  on public.cart_items for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.cart_items from anon, authenticated;
grant select, delete on public.cart_items to authenticated;
grant insert (user_id, product_id, quantity) on public.cart_items to authenticated;
grant update (quantity) on public.cart_items to authenticated;

-- ---------- Orders ----------
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
  clinic_name text not null,
  customer_name text not null default '',
  status text not null default 'placed'
    check (status in ('placed', 'accepted', 'ready', 'completed', 'cancelled')),
  fulfilment text not null check (fulfilment in ('delivery', 'pickup')),
  address_line text,
  city text,
  phone text not null,
  note text check (char_length(note) <= 300),
  total int not null check (total >= 0),
  cancelled_by text check (cancelled_by in ('owner', 'clinic')),
  decline_reason text check (decline_reason in ('out_of_stock', 'cannot_deliver', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_owner_idx on public.orders (owner_id, created_at desc);
create index if not exists orders_clinic_idx on public.orders (clinic_id, created_at desc);

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  product_id bigint references public.products (id) on delete set null,
  name text not null,
  price int not null check (price >= 0),
  quantity int not null check (quantity between 1 and 20)
);
create index if not exists order_items_order_idx on public.order_items (order_id);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Owners and their clinic read orders" on public.orders;
create policy "Owners and their clinic read orders"
  on public.orders for select to authenticated
  using (
    (select auth.uid()) = owner_id
    or exists (select 1 from public.clinics c
               where c.id = clinic_id and c.owner_id = (select auth.uid()))
  );

drop policy if exists "Order items follow the order" on public.order_items;
create policy "Order items follow the order"
  on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

revoke all on public.orders from anon, authenticated;
revoke all on public.order_items from anon, authenticated;
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;

-- ---------- Functions ----------
create or replace function public.place_order(
  p_clinic_id bigint,
  p_fulfilment text,
  p_address text,
  p_city text,
  p_phone text,
  p_note text
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  me record;
  clinic record;
  new_id bigint;
  total_price int;
  line_count int;
  stock_problem int;
begin
  select id, role, full_name into me from public.profiles where id = uid;
  if me.id is null or me.role <> 'owner' then
    raise exception 'Only pet owners can place orders.';
  end if;
  if p_fulfilment not in ('delivery', 'pickup') then
    raise exception 'Choose delivery or pickup.';
  end if;
  if char_length(trim(coalesce(p_phone, ''))) < 7 then
    raise exception 'Enter a phone number the clinic can call.';
  end if;
  if p_fulfilment = 'delivery'
     and (char_length(trim(coalesce(p_address, ''))) = 0 or char_length(trim(coalesce(p_city, ''))) = 0) then
    raise exception 'Enter your delivery address and city.';
  end if;
  if (select count(*) from public.orders
      where owner_id = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You have placed many orders in the last hour. Please try again later.';
  end if;

  select c.id, c.name into clinic
  from public.clinics c
  join public.profiles p on p.id = c.owner_id
  where c.id = p_clinic_id and p.role = 'vet' and p.approval_status = 'approved';
  if clinic.id is null then
    raise exception 'That clinic is not available.';
  end if;

  select count(*), coalesce(sum(pr.price * ci.quantity), 0),
         count(*) filter (where not pr.in_stock)
    into line_count, total_price, stock_problem
  from public.cart_items ci
  join public.products pr on pr.id = ci.product_id
  where ci.user_id = uid and pr.clinic_id = p_clinic_id;

  if line_count = 0 then
    raise exception 'Your cart has no products from this clinic.';
  end if;
  if stock_problem > 0 then
    raise exception 'Remove the out-of-stock products from your cart first.';
  end if;

  insert into public.orders
    (owner_id, clinic_id, clinic_name, customer_name, fulfilment, address_line, city, phone, note, total)
  values
    (uid, clinic.id, clinic.name, coalesce(me.full_name, ''), p_fulfilment,
     case when p_fulfilment = 'delivery' then nullif(trim(p_address), '') end,
     case when p_fulfilment = 'delivery' then nullif(trim(p_city), '') end,
     trim(p_phone), nullif(left(trim(coalesce(p_note, '')), 300), ''), total_price)
  returning id into new_id;

  insert into public.order_items (order_id, product_id, name, price, quantity)
  select new_id, pr.id, pr.name, pr.price, ci.quantity
  from public.cart_items ci
  join public.products pr on pr.id = ci.product_id
  where ci.user_id = uid and pr.clinic_id = p_clinic_id;

  delete from public.cart_items ci
  using public.products pr
  where ci.user_id = uid and pr.id = ci.product_id and pr.clinic_id = p_clinic_id;

  return new_id;
end;
$$;

create or replace function public.cancel_order(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders
  set status = 'cancelled', cancelled_by = 'owner', updated_at = now()
  where id = p_id and owner_id = auth.uid() and status = 'placed';
  if not found then
    raise exception 'This order can no longer be cancelled. Please call the clinic.';
  end if;
end;
$$;

create or replace function public.update_order_status(p_id bigint, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  select o.status into current_status
  from public.orders o
  join public.clinics c on c.id = o.clinic_id
  where o.id = p_id and c.owner_id = auth.uid();
  if current_status is null then
    raise exception 'Order not found.';
  end if;

  if not (
    (current_status = 'placed' and p_status in ('accepted', 'cancelled'))
    or (current_status = 'accepted' and p_status in ('ready', 'cancelled'))
    or (current_status = 'ready' and p_status = 'completed')
  ) then
    raise exception 'This order cannot move from % to %.', current_status, p_status;
  end if;

  if p_status = 'cancelled' and coalesce(p_reason, '') not in ('out_of_stock', 'cannot_deliver', 'other') then
    raise exception 'Choose a reason.';
  end if;

  update public.orders
  set status = p_status,
      cancelled_by = case when p_status = 'cancelled' then 'clinic' else cancelled_by end,
      decline_reason = case when p_status = 'cancelled' then p_reason else decline_reason end,
      updated_at = now()
  where id = p_id;
end;
$$;

revoke execute on function public.place_order(bigint, text, text, text, text, text) from public, anon;
revoke execute on function public.cancel_order(bigint) from public, anon;
revoke execute on function public.update_order_status(bigint, text, text) from public, anon;
grant execute on function public.place_order(bigint, text, text, text, text, text) to authenticated;
grant execute on function public.cancel_order(bigint) to authenticated;
grant execute on function public.update_order_status(bigint, text, text) to authenticated;
