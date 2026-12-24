-- Notifications (bell) and Messages (chat). Safe to run more than once.
-- Notifications are created by triggers when a booking, order or boarding request
-- changes. Chat is only allowed between people who already have a booking, an order
-- or a boarding request together.

create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "Read own notifications" on public.notifications;
create policy "Read own notifications" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;

create or replace function public.notify(p_user uuid, p_title text, p_body text, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  insert into public.notifications (user_id, title, body, link) values (p_user, p_title, p_body, p_link);
  -- keep only the newest 100 per person
  delete from public.notifications
  where user_id = p_user and id not in (
    select id from public.notifications where user_id = p_user order by id desc limit 100);
end;
$$;
revoke execute on function public.notify(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.mark_notifications_read()
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;
revoke execute on function public.mark_notifications_read() from public, anon;
grant execute on function public.mark_notifications_read() to authenticated;

-- Appointments -------------------------------------------------------------
create or replace function public.trg_notify_appointment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare biz uuid;
begin
  select owner_id into biz from public.clinics where id = new.clinic_id;
  if tg_op = 'INSERT' then
    perform public.notify(biz, 'New appointment request',
      new.customer_name || ' asked for an appointment for ' || new.pet_name || '.', null);
  elsif new.status is distinct from old.status then
    if new.status = 'confirmed' then
      perform public.notify(new.owner_id, 'Appointment confirmed',
        new.clinic_name || ' confirmed your appointment.', 'bookings');
    elsif new.status = 'declined' then
      perform public.notify(new.owner_id, 'Appointment declined',
        new.clinic_name || ' could not take your appointment.', 'bookings');
    elsif new.status = 'completed' then
      perform public.notify(new.owner_id, 'Visit completed',
        'Your visit at ' || new.clinic_name || ' is marked completed.', 'bookings');
    elsif new.status = 'cancelled' then
      perform public.notify(biz, 'Appointment cancelled',
        new.customer_name || ' cancelled an appointment.', null);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists notify_appointment on public.appointments;
create trigger notify_appointment after insert or update of status on public.appointments
  for each row execute function public.trg_notify_appointment();

-- Orders -------------------------------------------------------------------
create or replace function public.trg_notify_order()
returns trigger language plpgsql security definer set search_path = '' as $$
declare biz uuid;
begin
  select owner_id into biz from public.clinics where id = new.clinic_id;
  if tg_op = 'INSERT' then
    perform public.notify(biz, 'New order',
      new.customer_name || ' placed an order of Rs. ' || new.total || '.', null);
  elsif new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform public.notify(new.owner_id, 'Order accepted', new.clinic_name || ' accepted your order.', 'shop');
    elsif new.status = 'ready' then
      perform public.notify(new.owner_id, 'Order on the way',
        case when new.fulfilment = 'delivery' then 'Your order is out for delivery.' else 'Your order is ready for pickup.' end,
        'shop');
    elsif new.status = 'completed' then
      perform public.notify(new.owner_id, 'Order completed', 'Your order from ' || new.clinic_name || ' is complete.', 'shop');
    elsif new.status = 'cancelled' then
      if new.cancelled_by = 'clinic' then
        perform public.notify(new.owner_id, 'Order declined', new.clinic_name || ' could not take your order.', 'shop');
      else
        perform public.notify(biz, 'Order cancelled', new.customer_name || ' cancelled an order.', null);
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists notify_order on public.orders;
create trigger notify_order after insert or update of status on public.orders
  for each row execute function public.trg_notify_order();

-- Boarding -----------------------------------------------------------------
create or replace function public.trg_notify_boarding()
returns trigger language plpgsql security definer set search_path = '' as $$
declare biz uuid;
begin
  select owner_id into biz from public.shelters where id = new.shelter_id;
  if tg_op = 'INSERT' then
    perform public.notify(biz, 'New boarding request',
      new.customer_name || ' wants to board ' || new.pet_name || '.', null);
  elsif new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform public.notify(new.owner_id, 'Boarding accepted',
        new.shelter_name || ' accepted the stay for ' || new.pet_name || '.', 'bookings');
    elsif new.status = 'declined' then
      perform public.notify(new.owner_id, 'Boarding declined',
        new.shelter_name || ' could not take ' || new.pet_name || '.', 'bookings');
    elsif new.status = 'completed' then
      perform public.notify(new.owner_id, 'Stay completed',
        'The stay at ' || new.shelter_name || ' is complete.', 'bookings');
    elsif new.status = 'cancelled' then
      perform public.notify(biz, 'Boarding cancelled', new.customer_name || ' cancelled a boarding request.', null);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists notify_boarding on public.boarding_requests;
create trigger notify_boarding after insert or update of status on public.boarding_requests
  for each row execute function public.trg_notify_boarding();

-- Messages -----------------------------------------------------------------
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_recipient_idx on public.messages (recipient_id, created_at desc);
create index if not exists messages_sender_idx on public.messages (sender_id, created_at desc);

alter table public.messages enable row level security;
drop policy if exists "Read my messages" on public.messages;
create policy "Read my messages" on public.messages
  for select to authenticated
  using ((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id);
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

-- Who can I chat with? Owners: clinics/shelters they have dealt with.
-- Clinics/shelters: owners who have dealt with them.
create or replace function public.chat_partners()
returns table (other_id uuid, other_name text)
language sql stable security definer set search_path = '' as $$
  select c.owner_id, c.name from public.clinics c
   where exists (select 1 from public.appointments a where a.clinic_id = c.id and a.owner_id = auth.uid())
      or exists (select 1 from public.orders o where o.clinic_id = c.id and o.owner_id = auth.uid())
  union
  select s.owner_id, s.name from public.shelters s
   where exists (select 1 from public.boarding_requests b where b.shelter_id = s.id and b.owner_id = auth.uid())
  union
  select x.owner_id, max(x.customer_name) from (
    select a.owner_id, a.customer_name from public.appointments a join public.clinics c on c.id = a.clinic_id where c.owner_id = auth.uid()
    union all
    select o.owner_id, o.customer_name from public.orders o join public.clinics c on c.id = o.clinic_id where c.owner_id = auth.uid()
    union all
    select b.owner_id, b.customer_name from public.boarding_requests b join public.shelters s on s.id = b.shelter_id where s.owner_id = auth.uid()
  ) x group by x.owner_id;
$$;
revoke execute on function public.chat_partners() from public, anon;
grant execute on function public.chat_partners() to authenticated;

create or replace function public.send_message(p_to uuid, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_id bigint;
  sender_name text;
begin
  if uid is null or p_to is null or p_to = uid then raise exception 'Choose who to message.'; end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Write a message first.'; end if;
  if char_length(p_body) > 1000 then raise exception 'Messages can be up to 1000 characters.'; end if;
  if not exists (select 1 from public.chat_partners() cp where cp.other_id = p_to) then
    raise exception 'You can only message someone you have a booking, order or boarding request with.';
  end if;
  if (select count(*) from public.messages where sender_id = uid and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little. Try again in a minute.';
  end if;
  insert into public.messages (sender_id, recipient_id, body) values (uid, p_to, trim(p_body)) returning id into new_id;
  select coalesce(nullif(full_name, ''), 'Someone') into sender_name from public.profiles where id = uid;
  perform public.notify(p_to, 'New message', sender_name || ' sent you a message.', 'messages');
  return new_id;
end;
$$;
revoke execute on function public.send_message(uuid, text) from public, anon;
grant execute on function public.send_message(uuid, text) to authenticated;

create or replace function public.mark_thread_read(p_other uuid)
returns void language sql security definer set search_path = '' as $$
  update public.messages set read_at = now()
  where recipient_id = auth.uid() and sender_id = p_other and read_at is null;
$$;
revoke execute on function public.mark_thread_read(uuid) from public, anon;
grant execute on function public.mark_thread_read(uuid) to authenticated;
