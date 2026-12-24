-- Fix: the cart and wishlist insert policies counted rows of their own table,
-- which makes Postgres report "infinite recursion detected in policy".
-- The size limits move into triggers instead. Safe to run more than once.

drop policy if exists "Owners add to their wishlist" on public.wishlist_items;
create policy "Owners add to their wishlist"
  on public.wishlist_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner')
  );

drop policy if exists "Owners add to their cart" on public.cart_items;
create policy "Owners add to their cart"
  on public.cart_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'owner')
  );

create or replace function public.limit_wishlist_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.wishlist_items where user_id = new.user_id) >= 100 then
    raise exception 'Your wishlist is full (100 products).';
  end if;
  return new;
end;
$$;

create or replace function public.limit_cart_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.cart_items where user_id = new.user_id) >= 50 then
    raise exception 'Your cart is full (50 products).';
  end if;
  return new;
end;
$$;

revoke execute on function public.limit_wishlist_size() from public, anon, authenticated;
revoke execute on function public.limit_cart_size() from public, anon, authenticated;

drop trigger if exists limit_wishlist_size on public.wishlist_items;
create trigger limit_wishlist_size
  before insert on public.wishlist_items
  for each row execute function public.limit_wishlist_size();

drop trigger if exists limit_cart_size on public.cart_items;
create trigger limit_cart_size
  before insert on public.cart_items
  for each row execute function public.limit_cart_size();
