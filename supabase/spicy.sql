-- Love Birds: spicy photos in chat. A spicy photo arrives under steam you wipe off, or under a sticker
-- you peel away. It can burn after one look, and it can ask for one back before it opens.
-- It never shows in Memories, search, look-back, pins or backups.
-- Run this in the Supabase SQL Editor after daily-talk.sql. It is safe to run more than once.

-- ---------------------------------------------------------------------------
-- What a spicy photo is
-- ---------------------------------------------------------------------------

-- spicy: how it's covered. 'steam', or 'sticker:<emoji>:<x>:<y>:<size>' with the sticker's place on the photo.
alter table public.messages add column if not exists spicy text;
-- Burns 10 seconds after your partner opens it.
alter table public.messages add column if not exists view_once boolean not null default false;
-- Stays locked until your partner sends a spicy photo back.
alter table public.messages add column if not exists pair_ask boolean not null default false;
-- On a photo sent back: the spicy photo it unlocks.
alter table public.messages add column if not exists pair_of uuid references public.messages (id) on delete set null;
-- When the photo it asked for came back.
alter table public.messages add column if not exists paired_at timestamptz;
-- When a view-once photo burned. The photo itself is deleted.
alter table public.messages add column if not exists burned_at timestamptz;

do $$
begin
  alter table public.messages add constraint messages_spicy_check check (spicy is null or length(spicy) <= 80);
exception when duplicate_object then null;
end $$;

-- Spicy photos go in their own folder, <couple>/spicy/, and only those can be deleted from the app.
do $$
begin
  create policy "couple deletes spicy photos" on storage.objects for delete to authenticated
    using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_couple_id()::text and (storage.foldername(name))[2] = 'spicy');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications say only that something spicy is waiting
-- ---------------------------------------------------------------------------

create or replace function public.spicy_note(p_spicy text, p_pair_ask boolean, p_pair_of uuid)
returns text language sql immutable as $$
  select case
    when p_pair_of is not null then 'Sent one back 🔥 Yours is unlocked'
    when coalesce(p_pair_ask, false) then 'Something spicy for you 🔥 Send one back to unlock it'
    else 'Something spicy for you 🔥'
  end
$$;

create or replace function public.on_message_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.deliver_at is not null and new.deliver_at > now() then return new; end if;
  perform public.notify_partner(
    new.sender_id,
    case
      when public.partner_private(new.sender_id) then 'New message 💌'
      when new.spicy is not null then public.spicy_note(new.spicy, new.pair_ask, new.pair_of)
      else public.message_note(new.body, new.audio_path, new.sticker, new.image_path, new.tone, new.secret, false)
    end,
    '/chat'
  );
  return new;
end $$;

create or replace function public.deliver_due_messages()
returns int language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select id, sender_id, body, audio_path, sticker, image_path, tone, secret, spicy, pair_ask, pair_of from public.messages
    where deliver_at is not null and delivered_at is null and deliver_at <= now() and unsent_at is null
    order by deliver_at
    for update skip locked
  loop
    update public.messages set delivered_at = now() where id = r.id;
    perform public.notify_partner(
      r.sender_id,
      case
        when public.partner_private(r.sender_id) then 'New message 💌'
        when r.spicy is not null then public.spicy_note(r.spicy, r.pair_ask, r.pair_of)
        else public.message_note(r.body, r.audio_path, r.sticker, r.image_path, r.tone, r.secret, false)
      end,
      '/chat'
    );
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Sending one back unlocks the one that asked for it
-- ---------------------------------------------------------------------------

create or replace function public.on_spicy_pair()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.pair_of is not null and new.spicy is not null then
    update public.messages set paired_at = now()
    where id = new.pair_of and couple_id = new.couple_id and sender_id <> new.sender_id
      and pair_ask and paired_at is null;
  end if;
  return new;
end $$;

drop trigger if exists spicy_pair on public.messages;
create trigger spicy_pair after insert on public.messages
  for each row execute function public.on_spicy_pair();

-- ---------------------------------------------------------------------------
-- Opening and burning
-- ---------------------------------------------------------------------------

-- Wiping off the steam or peeling the sticker. Your partner hears that you opened it.
create or replace function public.open_spicy(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sender uuid;
  v_once boolean;
begin
  update public.messages set revealed_at = now()
  where id = p_id and couple_id = public.my_couple_id() and sender_id <> auth.uid()
    and spicy is not null and revealed_at is null and unsent_at is null and burned_at is null
    and (not pair_ask or paired_at is not null)
    and (deliver_at is null or deliver_at <= now())
  returning sender_id, view_once into v_sender, v_once;
  if v_sender is not null then
    perform public.notify_partner(auth.uid(), case when v_once then 'Opened your spicy photo 🔥 It burns in 10 seconds' else 'Opened your spicy photo 🔥' end, '/chat');
  end if;
end $$;

-- A view-once photo burns 10 seconds after it was opened. Gives back where the photo was, so the app
-- can delete it. Either of you can burn it once its time is up.
create or replace function public.burn_spicy(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_path text;
begin
  select image_path into v_path from public.messages
  where id = p_id and couple_id = public.my_couple_id()
    and spicy is not null and view_once and burned_at is null and revealed_at is not null
    and (sender_id <> auth.uid() or revealed_at < now() - interval '10 seconds')
  for update;
  if not found then return null; end if;
  update public.messages set burned_at = now(), image_path = null where id = p_id;
  return v_path;
end $$;

revoke execute on function public.spicy_note(text, boolean, uuid) from public, anon, authenticated;
revoke execute on function public.on_spicy_pair() from public, anon, authenticated;
revoke execute on function public.open_spicy(uuid) from public, anon;
grant execute on function public.open_spicy(uuid) to authenticated;
revoke execute on function public.burn_spicy(uuid) from public, anon;
grant execute on function public.burn_spicy(uuid) to authenticated;

-- Lets the app see the new columns and functions straight away.
notify pgrst, 'reload schema';
