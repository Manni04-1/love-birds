-- Love Birds: music. Songs you send each other gather in Our soundtrack, your partner can put one
-- on repeat (or say it's not their vibe), you can pin one as "our song", listen together, and
-- show what you're listening to right now.
-- Run this in the Supabase SQL Editor after late-answers.sql. It is safe to run more than once.

-- ---------------------------------------------------------------------------
-- Finding songs in messages
-- ---------------------------------------------------------------------------

-- The first link in a message to a music app or YouTube, without the punctuation around it.
create or replace function public.song_link(p_body text)
returns text language sql immutable as $$
  select nullif(regexp_replace(
    substring(p_body from '(?i)(https?://(?:open\.spotify\.com|spotify\.link|(?:www\.|m\.|music\.)?youtube\.com|youtu\.be|music\.apple\.com|(?:www\.)?boomplay\.com|(?:www\.)?audiomack\.com|(?:(?:www|m|on)\.)?soundcloud\.com|(?:www\.)?deezer\.com|deezer\.page\.link|link\.deezer\.com)/[^\s<>"]+)'),
    '[.,;:!?''")\]}]+$', ''), '')
$$;

-- One key per song, so the same song shared twice is kept once. Must match songKey() in src/lib/music.ts.
create or replace function public.song_key(p_url text)
returns text language plpgsql immutable as $$
declare
  v_yt text;
  v text;
  v_host text;
begin
  if p_url ~* '^https?://([a-z]+\.)?(youtube\.com|youtu\.be)/' then
    v_yt := coalesce(
      substring(p_url from 'youtu\.be/([A-Za-z0-9_-]{6,})'),
      substring(p_url from '[?&]v=([A-Za-z0-9_-]{6,})'),
      substring(p_url from '/(?:shorts|live|embed)/([A-Za-z0-9_-]{6,})')
    );
    if v_yt is not null then return 'youtube:' || v_yt; end if;
  end if;
  v := regexp_replace(p_url, '^https?://(www\.|m\.)?', '', 'i');
  v := regexp_replace(v, '[?#].*$', '');
  v := regexp_replace(v, '/intl-[A-Za-z_-]+/', '/');
  v := regexp_replace(v, '/+$', '');
  v_host := split_part(v, '/', 1);
  return lower(v_host) || substr(v, length(v_host) + 1);
end $$;

-- ---------------------------------------------------------------------------
-- Our soundtrack
-- ---------------------------------------------------------------------------

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples on delete cascade,
  added_by uuid not null references auth.users on delete cascade,
  message_id uuid references public.messages on delete set null,
  url text not null check (char_length(url) between 8 and 600),
  key text not null check (char_length(key) between 3 and 600),
  -- What the song is. Filled in by whichever phone first reads the link.
  title text check (title is null or char_length(title) <= 200),
  artist text check (artist is null or char_length(artist) <= 200),
  cover text check (cover is null or char_length(cover) <= 1000),
  -- Why this song: the words sent with the link, and editable later.
  note text check (note is null or char_length(note) <= 500),
  -- What the one who didn't send it thinks.
  vibe text check (vibe is null or vibe in ('repeat', 'skip')),
  vibe_at timestamptz,
  -- The most recently pinned song is "our song".
  ours_at timestamptz,
  created_at timestamptz not null default now(),
  unique (couple_id, key)
);
create index if not exists songs_couple_idx on public.songs (couple_id, created_at desc);
create index if not exists songs_message_idx on public.songs (message_id);

alter table public.songs enable row level security;
drop policy if exists "couple reads songs" on public.songs;
create policy "couple reads songs" on public.songs for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "couple edits songs" on public.songs;
create policy "couple edits songs" on public.songs for update to authenticated
  using (couple_id = public.my_couple_id()) with check (couple_id = public.my_couple_id());
drop policy if exists "couple removes songs" on public.songs;
create policy "couple removes songs" on public.songs for delete to authenticated
  using (couple_id = public.my_couple_id());
-- Songs are added by sending them in the chat. The vibe goes through set_song_vibe.
revoke insert, update on public.songs from anon, authenticated;
grant update (title, artist, cover, note, ours_at) on public.songs to authenticated;
revoke all on public.songs from anon;

-- A message with a music link adds the song to Our soundtrack. Secrets stay out until... never:
-- a secret is a secret. A scheduled message's song shows up when the message does.
create or replace function public.on_message_song()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_url text;
  v_note text;
begin
  if new.body is null or coalesce(new.secret, false) or new.unsent_at is not null then return new; end if;
  v_url := public.song_link(new.body);
  if v_url is null then return new; end if;
  v_note := nullif(regexp_replace(btrim(regexp_replace(replace(new.body, v_url, ''), '\s+', ' ', 'g')), '\s+[.,;:!?]+$', ''), '');
  insert into public.songs (couple_id, added_by, message_id, url, key, note, created_at)
  values (new.couple_id, new.sender_id, new.id, left(v_url, 600), left(public.song_key(v_url), 600), left(v_note, 500), coalesce(new.deliver_at, now()))
  on conflict (couple_id, key) do nothing;
  return new;
end $$;

drop trigger if exists add_song on public.messages;
create trigger add_song after insert on public.messages
  for each row execute function public.on_message_song();

-- Unsending the message takes its song off the soundtrack too.
create or replace function public.on_message_song_unsent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.unsent_at is not null and old.unsent_at is null then
    delete from public.songs where message_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists remove_unsent_song on public.messages;
create trigger remove_unsent_song after update of unsent_at on public.messages
  for each row execute function public.on_message_song_unsent();

-- Songs you've already sent each other start the soundtrack off.
insert into public.songs (couple_id, added_by, message_id, url, key, note, created_at)
select distinct on (m.couple_id, public.song_key(public.song_link(m.body)))
  m.couple_id, m.sender_id, m.id,
  left(public.song_link(m.body), 600),
  left(public.song_key(public.song_link(m.body)), 600),
  left(nullif(regexp_replace(btrim(regexp_replace(replace(m.body, public.song_link(m.body), ''), '\s+', ' ', 'g')), '\s+[.,;:!?]+$', ''), ''), 500),
  coalesce(m.deliver_at, m.created_at)
from public.messages m
where m.body is not null and m.unsent_at is null and not coalesce(m.secret, false)
  and public.song_link(m.body) is not null
order by m.couple_id, public.song_key(public.song_link(m.body)), m.created_at
on conflict (couple_id, key) do nothing;

-- "On repeat" or "not my vibe", from the one who didn't send the song. Tells the sender.
create or replace function public.set_song_vibe(p_song uuid, p_vibe text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_song public.songs;
begin
  if p_vibe is not null and p_vibe not in ('repeat', 'skip') then raise exception 'Pick on repeat or not my vibe.'; end if;
  select * into v_song from public.songs where id = p_song and couple_id = public.my_couple_id();
  if v_song.id is null then raise exception 'That song has gone.'; end if;
  if v_song.added_by = auth.uid() then raise exception 'Your partner picks the vibe for songs you send.'; end if;
  update public.songs set vibe = p_vibe, vibe_at = case when p_vibe is null then null else now() end where id = p_song;
  if p_vibe is not null and p_vibe is distinct from v_song.vibe then
    perform public.notify_partner(
      auth.uid(),
      case p_vibe
        when 'repeat' then 'Put your song on repeat 🔁 ' || coalesce('"' || left(v_song.title, 60) || '"', '')
        else 'Says ' || coalesce('"' || left(v_song.title, 60) || '"', 'your song') || ' is not their vibe 🙈'
      end,
      '/soundtrack'
    );
  end if;
end $$;

-- Asks your partner to come and listen to a song with you, right now.
create or replace function public.invite_to_listen(p_song uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_title text;
begin
  select coalesce(title, 'a song') into v_title from public.songs where id = p_song and couple_id = public.my_couple_id();
  if v_title is null then raise exception 'That song has gone.'; end if;
  perform public.notify_partner(auth.uid(), '🎧 Come listen to "' || left(v_title, 60) || '" with me, right now', '/chat?listen=' || p_song);
end $$;

revoke execute on function public.set_song_vibe(uuid, text) from public, anon;
grant execute on function public.set_song_vibe(uuid, text) to authenticated;
revoke execute on function public.invite_to_listen(uuid) from public, anon;
grant execute on function public.invite_to_listen(uuid) to authenticated;
revoke execute on function public.on_message_song() from public, anon, authenticated;
revoke execute on function public.on_message_song_unsent() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Now playing: what each of you is listening to
-- ---------------------------------------------------------------------------

create table if not exists public.now_playing (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  couple_id uuid not null references public.couples on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  artist text check (artist is null or char_length(artist) <= 200),
  url text check (url is null or char_length(url) <= 600),
  cover text check (cover is null or char_length(cover) <= 1000),
  updated_at timestamptz not null default now()
);

alter table public.now_playing enable row level security;
drop policy if exists "couple reads now playing" on public.now_playing;
create policy "couple reads now playing" on public.now_playing for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "set my now playing" on public.now_playing;
create policy "set my now playing" on public.now_playing for insert to authenticated
  with check (user_id = auth.uid() and couple_id = public.my_couple_id());
drop policy if exists "change my now playing" on public.now_playing;
create policy "change my now playing" on public.now_playing for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and couple_id = public.my_couple_id());
drop policy if exists "clear my now playing" on public.now_playing;
create policy "clear my now playing" on public.now_playing for delete to authenticated
  using (user_id = auth.uid());
revoke all on public.now_playing from anon;

-- ---------------------------------------------------------------------------
-- Live updates
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['songs', 'now_playing'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Lets the app see the new tables and functions straight away.
notify pgrst, 'reload schema';
