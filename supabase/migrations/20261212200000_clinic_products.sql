-- Products are sold by vet clinics, not by separate seller shops.
-- This removes the seller-shop tables from 20261212180000_shops.sql and creates
-- clinic products instead. Safe to run more than once.

drop view if exists public.public_products;
drop view if exists public.public_shops;
drop table if exists public.products;
drop trigger if exists on_seller_profile_created on public.profiles;
drop function if exists public.create_shop_for_seller();
drop table if exists public.shops;

create table public.products (
  id bigint generated always as identity primary key,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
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

create index products_clinic_id_idx on public.products (clinic_id);

alter table public.products enable row level security;

create policy "Vets read their own products"
  on public.products for select to authenticated
  using (exists (select 1 from public.clinics c
                 where c.id = clinic_id and c.owner_id = (select auth.uid())));

create policy "Vets add products to their clinic"
  on public.products for insert to authenticated
  with check (exists (select 1 from public.clinics c
                      where c.id = clinic_id and c.owner_id = (select auth.uid())));

create policy "Vets update their own products"
  on public.products for update to authenticated
  using (exists (select 1 from public.clinics c
                 where c.id = clinic_id and c.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.clinics c
                      where c.id = clinic_id and c.owner_id = (select auth.uid())));

create policy "Vets delete their own products"
  on public.products for delete to authenticated
  using (exists (select 1 from public.clinics c
                 where c.id = clinic_id and c.owner_id = (select auth.uid())));

revoke all on public.products from anon, authenticated;
grant select, delete on public.products to authenticated;
grant insert (clinic_id, name, description, category, animals, price, in_stock, photo_url)
  on public.products to authenticated;
grant update (name, description, category, animals, price, in_stock, photo_url)
  on public.products to authenticated;

-- Public list: products of approved vets' clinics, with the clinic's public details.
create view public.public_products as
select pr.id, pr.clinic_id, c.name as clinic_name, c.address_line as clinic_address,
       c.city as clinic_city, c.phone as clinic_phone, c.lat as clinic_lat, c.lng as clinic_lng,
       pr.name, pr.description, pr.category, pr.animals, pr.price, pr.in_stock, pr.photo_url
from public.products pr
join public.clinics c on c.id = pr.clinic_id
join public.profiles p on p.id = c.owner_id
where p.role = 'vet' and p.approval_status = 'approved';

revoke all on public.public_products from public, anon, authenticated;
grant select on public.public_products to anon, authenticated;
