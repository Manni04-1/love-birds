-- Love Birds: pins you can put in your own order, kisses in the chat, talk decks you play together,
-- chats saved as memories, a cover for your memory book, and badges for places.
-- Run this in the Supabase SQL Editor after love-jar.sql. It is safe to run more than once.

-- ---------------------------------------------------------------------------
-- Love notes (the chat)
-- ---------------------------------------------------------------------------

-- Puts your own pins in the order you give, first one first. Your partner's pins stay as they are,
-- and a message you haven't pinned is left alone.
create or replace function public.order_pins(p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me text := auth.uid()::text;
begin
  if coalesce(array_length(p_ids, 1), 0) > 200 then raise exception 'That''s too many pins to sort.'; end if;
  with new_order as (
    select id, min(n) as n from unnest(p_ids) with ordinality as t(id, n) group by id
  ), changed as (
    select m.id, m.pins || jsonb_build_object(v_me, now() - make_interval(secs => o.n)) as pins
    from public.messages m join new_order o on o.id = m.id
    where m.couple_id = public.my_couple_id() and m.unsent_at is null and m.pins ? v_me
  )
  update public.messages m
  set pins = c.pins,
      pinned_at = (select max(value::timestamptz) from jsonb_each_text(c.pins)),
      pinned_by = (select key::uuid from jsonb_each_text(c.pins) order by value::timestamptz desc limit 1)
  from changed c where m.id = c.id;
end $$;

-- A kiss in the chat says it's a kiss.
create or replace function public.message_note(p_body text, p_audio text, p_sticker text, p_image text, p_tone text, p_secret boolean, p_private boolean)
returns text language sql immutable as $$
  select case
    when p_private then 'New message 💌'
    when coalesce(p_secret, false) then case when p_image is not null then 'Sent you a secret photo 🙈 Scratch it to see it' else 'Sent you a secret 🙈 Scratch it to see it' end
    when p_sticker like 'hug:%' then 'Sent you a hug 🤗'
    when p_sticker like 'kiss:%' then 'Sent you a kiss 💋'
    when p_body is not null and p_tone = 'loud' then '📣 ' || left(p_body, 160)
    when p_body is not null and p_tone = 'whisper' then '🤫 psst… ' || left(p_body, 160)
    else public.message_preview(p_body, p_audio, p_sticker, false)
  end
$$;

-- ---------------------------------------------------------------------------
-- Talk decks you play together
-- ---------------------------------------------------------------------------

-- Where you both are in each deck: the card on the table, how it was shuffled and the cards put
-- at the back. turn goes up by one each time, so two taps at the same moment only move one card on.
create table if not exists public.talk_table (
  couple_id uuid not null references public.couples on delete cascade,
  level text not null check (level in ('light', 'deep', 'flirty', 'erotic')),
  card_key text check (char_length(card_key) between 1 and 40),
  seed integer not null default 0,
  back_keys text[] not null default '{}' check (coalesce(array_length(back_keys, 1), 0) <= 400),
  turn integer not null default 0,
  last_action text check (last_action in ('draw', 'skip', 'answered', 'shuffle', 'pick')),
  last_by uuid not null default auth.uid() references auth.users on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (couple_id, level)
);
alter table public.talk_table enable row level security;
drop policy if exists "couple reads the table" on public.talk_table;
create policy "couple reads the table" on public.talk_table for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "couple deals a card" on public.talk_table;
create policy "couple deals a card" on public.talk_table for insert to authenticated
  with check (couple_id = public.my_couple_id() and last_by = auth.uid());
drop policy if exists "couple moves a card on" on public.talk_table;
create policy "couple moves a card on" on public.talk_table for update to authenticated
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id() and last_by = auth.uid());
revoke all on public.talk_table from anon;

-- Favourite cards. Each of you has your own, and you both see them.
create table if not exists public.talk_favourites (
  couple_id uuid not null references public.couples on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  level text not null check (level in ('light', 'deep', 'flirty', 'erotic')),
  card_key text not null check (char_length(card_key) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (couple_id, user_id, level, card_key)
);
alter table public.talk_favourites enable row level security;
drop policy if exists "couple reads favourite cards" on public.talk_favourites;
create policy "couple reads favourite cards" on public.talk_favourites for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "favourite a card" on public.talk_favourites;
create policy "favourite a card" on public.talk_favourites for insert to authenticated
  with check (couple_id = public.my_couple_id() and user_id = auth.uid());
drop policy if exists "unfavourite own card" on public.talk_favourites;
create policy "unfavourite own card" on public.talk_favourites for delete to authenticated
  using (user_id = auth.uid());
revoke update on public.talk_favourites from anon, authenticated;
revoke all on public.talk_favourites from anon;

-- ---------------------------------------------------------------------------
-- Memories
-- ---------------------------------------------------------------------------

-- A bit of your chat kept with a memory: [{"by": "<user id>", "text": "...", "at": "<time>"}], oldest first.
alter table public.memories add column if not exists chat jsonb;
do $$
begin
  alter table public.memories add constraint memories_chat_check
    check (chat is null or (jsonb_typeof(chat) = 'array' and pg_column_size(chat) <= 60000));
exception when duplicate_object then null;
end $$;

-- The cover of your memory book, shared by you both.
create table if not exists public.book_covers (
  couple_id uuid primary key references public.couples on delete cascade,
  title text check (char_length(title) <= 40),
  color text not null default 'theme' check (color ~ '^[a-z-]{1,20}$'),
  art text not null default 'heart' check (art ~ '^[a-z-]{1,20}$'),
  photo_path text check (char_length(photo_path) <= 300),
  updated_by uuid not null default auth.uid() references auth.users on delete cascade,
  updated_at timestamptz not null default now()
);
alter table public.book_covers enable row level security;
drop policy if exists "couple reads the cover" on public.book_covers;
create policy "couple reads the cover" on public.book_covers for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "couple makes the cover" on public.book_covers;
create policy "couple makes the cover" on public.book_covers for insert to authenticated
  with check (couple_id = public.my_couple_id() and updated_by = auth.uid());
drop policy if exists "couple changes the cover" on public.book_covers;
create policy "couple changes the cover" on public.book_covers for update to authenticated
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id() and updated_by = auth.uid());
revoke all on public.book_covers from anon;

-- Badges in Places, such as your first beach visit: which memory earned each one.
create table if not exists public.place_badges (
  couple_id uuid not null references public.couples on delete cascade,
  badge text not null check (badge ~ '^[a-z-]{1,30}$'),
  memory_id uuid not null references public.memories on delete cascade,
  given_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (couple_id, badge)
);
alter table public.place_badges enable row level security;
drop policy if exists "couple reads badges" on public.place_badges;
create policy "couple reads badges" on public.place_badges for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "couple gives a badge" on public.place_badges;
create policy "couple gives a badge" on public.place_badges for insert to authenticated
  with check (
    couple_id = public.my_couple_id() and given_by = auth.uid()
    and exists (select 1 from public.memories m where m.id = memory_id and m.couple_id = public.my_couple_id())
  );
drop policy if exists "couple takes a badge back" on public.place_badges;
create policy "couple takes a badge back" on public.place_badges for delete to authenticated
  using (couple_id = public.my_couple_id());
revoke update on public.place_badges from anon, authenticated;
revoke all on public.place_badges from anon;

-- ---------------------------------------------------------------------------
-- Who can call what, and live updates
-- ---------------------------------------------------------------------------

revoke execute on function public.order_pins(uuid[]) from public, anon;
grant execute on function public.order_pins(uuid[]) to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['talk_table', 'talk_talked', 'talk_favourites'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Lets the app see the new tables and column straight away.
notify pgrst, 'reload schema';
