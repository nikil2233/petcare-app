-- Shops and products: one shop per seller account, products owned by the shop,
-- public lists for approved sellers, and a storage bucket for product photos.
-- Safe to run more than once.

create table if not exists public.shops (
  id bigint generated always as identity primary key,
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null default '',
  description text,
  address_line text,
  city text,
  district text,
  phone text,
  delivers boolean not null default false,
  opening_hours text,
  created_at timestamptz not null default now()
);

alter table public.shops enable row level security;

drop policy if exists "Sellers read their own shop" on public.shops;
create policy "Sellers read their own shop"
  on public.shops for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "Sellers update their own shop" on public.shops;
create policy "Sellers update their own shop"
  on public.shops for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

-- No insert policy: shops are created only by the trigger below.
revoke all on public.shops from anon, authenticated;
grant select on public.shops to authenticated;
grant update (name, description, address_line, city, district, phone, delivers, opening_hours)
  on public.shops to authenticated;

create or replace function public.create_shop_for_seller()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'seller' then
    insert into public.shops (owner_id, name, city, phone)
    values (new.id, coalesce(new.business_name, ''), new.city, new.phone);
  end if;
  return new;
end;
$$;

revoke execute on function public.create_shop_for_seller() from public, anon, authenticated;

drop trigger if exists on_seller_profile_created on public.profiles;
create trigger on_seller_profile_created
  after insert on public.profiles
  for each row execute function public.create_shop_for_seller();

insert into public.shops (owner_id, name, city, phone)
select p.id, coalesce(p.business_name, ''), p.city, p.phone
from public.profiles p
where p.role = 'seller'
  and not exists (select 1 from public.shops s where s.owner_id = p.id);

-- Products
create table if not exists public.products (
  id bigint generated always as identity primary key,
  shop_id bigint not null references public.shops (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (char_length(description) <= 1000),
  category text not null default 'other'
    check (category in ('food', 'medicine', 'toys', 'accessories', 'grooming', 'other')),
  animals text[] not null default '{dog,cat}',
  price int not null check (price between 0 and 10000000),   -- in LKR
  in_stock boolean not null default true,
  photo_url text,
  created_at timestamptz not null default now()
);

create index if not exists products_shop_id_idx on public.products (shop_id);

alter table public.products enable row level security;

drop policy if exists "Sellers read their own products" on public.products;
create policy "Sellers read their own products"
  on public.products for select to authenticated
  using (exists (select 1 from public.shops s
                 where s.id = shop_id and s.owner_id = (select auth.uid())));

drop policy if exists "Sellers add products to their shop" on public.products;
create policy "Sellers add products to their shop"
  on public.products for insert to authenticated
  with check (exists (select 1 from public.shops s
                      where s.id = shop_id and s.owner_id = (select auth.uid())));

drop policy if exists "Sellers update their own products" on public.products;
create policy "Sellers update their own products"
  on public.products for update to authenticated
  using (exists (select 1 from public.shops s
                 where s.id = shop_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.shops s
                      where s.id = shop_id and s.owner_id = (select auth.uid())));

drop policy if exists "Sellers delete their own products" on public.products;
create policy "Sellers delete their own products"
  on public.products for delete to authenticated
  using (exists (select 1 from public.shops s
                 where s.id = shop_id and s.owner_id = (select auth.uid())));

revoke all on public.products from anon, authenticated;
grant select, delete on public.products to authenticated;
grant insert (shop_id, name, description, category, animals, price, in_stock, photo_url)
  on public.products to authenticated;
grant update (name, description, category, animals, price, in_stock, photo_url)
  on public.products to authenticated;

-- Public lists: approved sellers only, and only safe columns.
create or replace view public.public_shops as
select s.id, s.name, s.description, s.address_line, s.city, s.district,
       s.phone, s.delivers, s.opening_hours
from public.shops s
join public.profiles p on p.id = s.owner_id
where p.role = 'seller' and p.approval_status = 'approved';

create or replace view public.public_products as
select pr.id, pr.shop_id, s.name as shop_name, s.city as shop_city,
       s.phone as shop_phone, s.delivers as shop_delivers,
       pr.name, pr.description, pr.category, pr.animals, pr.price,
       pr.in_stock, pr.photo_url
from public.products pr
join public.shops s on s.id = pr.shop_id
join public.profiles p on p.id = s.owner_id
where p.role = 'seller' and p.approval_status = 'approved';

revoke all on public.public_shops from public, anon, authenticated;
revoke all on public.public_products from public, anon, authenticated;
grant select on public.public_shops to anon, authenticated;
grant select on public.public_products to anon, authenticated;

-- Product photos: anyone can look, only the seller can upload into its own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Sellers upload their own product photos" on storage.objects;
create policy "Sellers upload their own product photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Sellers delete their own product photos" on storage.objects;
create policy "Sellers delete their own product photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
