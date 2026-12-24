-- Security tests (pgTAP). Run with: supabase test db
begin;
select plan(3);

select is_empty(
  $$ select tablename from pg_tables where schemaname = 'public' and not rowsecurity $$,
  'every table in the public schema has Row Level Security turned on'
);

select is_empty(
  $$ select table_name from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'anon'
       and privilege_type in ('INSERT', 'UPDATE', 'DELETE') $$,
  'guests (anon) cannot write directly to any table'
);

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and has_table_privilege('authenticated', c.oid, 'DELETE')
       and c.relname not in ('products', 'wishlist_items', 'cart_items') $$,
  'signed-in users can delete directly only from products, wishlist and cart (RLS limits it to their own rows)'
);

select * from finish();
rollback;
