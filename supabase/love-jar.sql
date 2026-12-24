-- Love Birds: the Love Jar, little surprises, surprise coupons, mood changes and themed daily questions.
-- Run this in the Supabase SQL Editor after own-pins.sql. It is safe to run more than once.

-- ---------------------------------------------------------------------------
-- The Love Jar: little notes for each other, pulled out one at a time
-- ---------------------------------------------------------------------------

create table if not exists public.jar_notes (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples on delete cascade,
  from_user uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('reason', 'compliment', 'memory', 'message')),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists jar_notes_couple_idx on public.jar_notes (couple_id, created_at desc);

-- You can read your own notes and the ones you've pulled out. The rest stay folded:
-- get_jar() says they're there without saying what's in them.
alter table public.jar_notes enable row level security;
drop policy if exists "read own or opened notes" on public.jar_notes;
create policy "read own or opened notes" on public.jar_notes for select to authenticated
  using (couple_id = public.my_couple_id() and (from_user = auth.uid() or opened_at is not null));
drop policy if exists "drop a note in" on public.jar_notes;
create policy "drop a note in" on public.jar_notes for insert to authenticated
  with check (couple_id = public.my_couple_id() and from_user = auth.uid() and opened_at is null);
drop policy if exists "take out own unopened note" on public.jar_notes;
create policy "take out own unopened note" on public.jar_notes for delete to authenticated
  using (couple_id = public.my_couple_id() and from_user = auth.uid() and opened_at is null);
revoke update on public.jar_notes from anon, authenticated;
revoke all on public.jar_notes from anon;

create or replace function public.get_jar()
returns table (id uuid, from_user uuid, kind text, body text, opened_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.from_user,
         case when n.from_user = auth.uid() or n.opened_at is not null then n.kind end,
         case when n.from_user = auth.uid() or n.opened_at is not null then n.body end,
         n.opened_at, n.created_at
  from public.jar_notes n
  where n.couple_id = public.my_couple_id()
  order by n.created_at desc, n.id;
$$;

-- Pulls out one of your partner's folded notes, whichever comes to hand. No row when there are none left.
create or replace function public.pull_jar_note()
returns table (id uuid, from_user uuid, kind text, body text, opened_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  select n.id into v_id from public.jar_notes n
  where n.couple_id = public.my_couple_id() and n.from_user <> auth.uid() and n.opened_at is null
  order by random() limit 1 for update skip locked;
  if v_id is null then return; end if;
  return query
    update public.jar_notes n set opened_at = now() where n.id = v_id
    returning n.id, n.from_user, n.kind, n.body, n.opened_at, n.created_at;
end $$;

-- Says a note went in, never what it says. Several in a row only notify once.
create or replace function public.on_jar_note()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.jar_notes
    where couple_id = new.couple_id and from_user = new.from_user and id <> new.id and created_at > now() - interval '10 minutes'
  ) then
    return new;
  end if;
  perform public.notify_partner(new.from_user, 'Dropped a note in your Love Jar 🫙', '/love-jar');
  return new;
end $$;

drop trigger if exists notify_jar_note on public.jar_notes;
create trigger notify_jar_note after insert on public.jar_notes
  for each row execute function public.on_jar_note();

-- ---------------------------------------------------------------------------
-- Little surprises: a hug, a kiss or flowers that play on your partner's screen
-- ---------------------------------------------------------------------------

create table if not exists public.surprises (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples on delete cascade,
  from_user uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('hug', 'kiss', 'flowers', 'chocolate', 'dance', 'sunshine')),
  seen_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists surprises_couple_idx on public.surprises (couple_id, created_at desc);

alter table public.surprises enable row level security;
drop policy if exists "couple reads surprises" on public.surprises;
create policy "couple reads surprises" on public.surprises for select to authenticated
  using (couple_id = public.my_couple_id());
revoke insert, update, delete on public.surprises from anon, authenticated;
revoke all on public.surprises from anon;

-- Sends one. The phone buzzes once a minute at most.
create or replace function public.send_surprise(p_kind text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_recent boolean;
  v_text text;
begin
  if v_couple is null then raise exception 'Link with your partner first.'; end if;
  v_text := case p_kind
    when 'hug' then 'Sent you a big hug 🤗'
    when 'kiss' then 'Blew you a kiss 💋'
    when 'flowers' then 'Sent you flowers 💐'
    when 'chocolate' then 'Sent you chocolates 🍫'
    when 'dance' then 'Wants to dance with you 💃'
    when 'sunshine' then 'Sent you some sunshine ☀️'
  end;
  if v_text is null then raise exception 'That surprise isn''t one we know.'; end if;
  select exists (
    select 1 from public.surprises
    where couple_id = v_couple and from_user = auth.uid() and created_at > now() - interval '1 minute'
  ) into v_recent;
  insert into public.surprises (couple_id, from_user, kind) values (v_couple, auth.uid(), p_kind);
  if not v_recent then perform public.notify_partner(auth.uid(), v_text, '/'); end if;
end $$;

-- Marks the ones your partner sent as seen, once they've played.
create or replace function public.see_surprises()
returns void language sql security definer set search_path = public as $$
  update public.surprises set seen_at = now()
  where couple_id = public.my_couple_id() and from_user <> auth.uid() and seen_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Now and then a surprise coupon turns up in one of your wallets
-- ---------------------------------------------------------------------------

alter table public.coupons add column if not exists surprise boolean not null default false;

-- The app asks when Home opens. At most one every ten days, on a day that can't be guessed, and you
-- take turns getting them. It counts as given by your partner, so they make it happen like any other,
-- and they can take it back until it's used.
create or replace function public.maybe_surprise_coupon()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_me uuid := auth.uid();
  v_them uuid := public.my_partner_id();
  v_last_at timestamptz;
  v_last_giver uuid;
  v_giver uuid;
  v_pick record;
begin
  if v_couple is null or v_them is null then return; end if;
  -- One phone at a time, so two opening together can't both add one.
  perform pg_advisory_xact_lock(hashtext('surprise-coupon:' || v_couple::text));
  select created_at, from_user into v_last_at, v_last_giver from public.coupons
  where couple_id = v_couple and surprise order by created_at desc limit 1;
  if v_last_at > now() - interval '10 days' then return; end if;
  -- About one day in four, the same answer all day however often you open the app.
  if mod(abs(hashtext(v_couple::text || current_date::text)::bigint), 4) <> 0 then return; end if;

  v_giver := case when v_last_giver is null then v_them when v_last_giver = v_me then v_them else v_me end;
  select * into v_pick from (values
    ('☕', 'A drink made just how you like it'),
    ('🎶', 'You pick the music all day'),
    ('🧦', 'A foot rub, ten whole minutes'),
    ('🌅', 'Watch the sunset together'),
    ('🍿', 'A film night, your pick'),
    ('🥘', 'Your favourite meal this week'),
    ('🚶', 'A walk with no phones'),
    ('🤗', 'A hug that lasts a full minute'),
    ('💃', 'One slow dance in the kitchen'),
    ('🍦', 'Dessert, on the house')
  ) as t(emoji, title) order by random() limit 1;

  -- The usual "gave you a coupon" stays quiet, and this one speaks for itself.
  perform set_config('lovebirds.quiet', '1', true);
  insert into public.coupons (couple_id, from_user, title, emoji, note, surprise)
  values (v_couple, v_giver, v_pick.title, v_pick.emoji, 'A little surprise from Love Birds.', true);
  perform set_config('lovebirds.quiet', '', true);
  perform public.notify_partner(v_giver, 'A surprise coupon just landed in your wallet 🎁', '/coupons');
end $$;

-- ---------------------------------------------------------------------------
-- Moods: hear about a change too, not only the first of the day
-- ---------------------------------------------------------------------------

create or replace function public.on_mood_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.emoji is not distinct from old.emoji and new.word is not distinct from old.word then return new; end if;
  -- Changing your mind straight away, or tidying up an old day, stays quiet.
  if old.updated_at > now() - interval '5 minutes' or new.day < current_date - 1 then return new; end if;
  perform public.notify_partner(
    new.user_id,
    'Now feeling ' || new.emoji || coalesce(' ' || nullif(trim(new.word), ''), ''),
    '/'
  );
  return new;
end $$;

drop trigger if exists notify_mood_change on public.moods;
create trigger notify_mood_change after update on public.moods
  for each row execute function public.on_mood_changed();

-- ---------------------------------------------------------------------------
-- Daily questions with a theme: deep on Mondays, fun on Wednesdays, flirty on
-- Fridays and close on Sundays. The app reads the category from here.
-- ---------------------------------------------------------------------------

alter table public.questions add column if not exists category text;
do $$
begin
  alter table public.questions add constraint questions_category_check
    check (category is null or category in ('fun', 'deep', 'flirty', 'intimate'));
exception when duplicate_object then null;
end $$;

insert into public.questions (text, category)
select v.text, v.category from (values
  (1, 'deep', 'What''s something you needed as a child that I can give you now?'),
  (2, 'deep', 'When did you last feel truly at peace, and what was around you?'),
  (3, 'deep', 'What''s a part of yourself you''re still learning to like?'),
  (4, 'deep', 'What does feeling safe with someone look like to you?'),
  (5, 'deep', 'What''s something you''ve forgiven that took a long time?'),
  (6, 'deep', 'What do you worry about for us, even a little?'),
  (7, 'deep', 'Which person shaped who you are the most, and how?'),
  (8, 'deep', 'What do you wish people asked you about more often?'),
  (9, 'deep', 'When you picture us old, what are we doing?'),
  (10, 'deep', 'What''s a hard time you came out of stronger?'),
  (11, 'deep', 'What do you find hardest to ask me for?'),
  (12, 'deep', 'What does success mean to you now, compared with five years ago?'),
  (13, 'deep', 'What''s a belief you hold that you''d never give up?'),
  (14, 'deep', 'When do you feel most like yourself?'),
  (15, 'deep', 'What''s something you''ve been carrying alone that we could carry together?'),
  (16, 'deep', 'What has loving me taught you about yourself?'),
  (17, 'fun', 'Which cartoon character would play me in the film of our life?'),
  (18, 'fun', 'We have to swap jobs for a day. What goes wrong first?'),
  (19, 'fun', 'What would our reality show be called?'),
  (20, 'fun', 'You can only eat one Kenyan street food for a year. Which one?'),
  (21, 'fun', 'What''s the silliest thing you''ve ever cried about?'),
  (22, 'fun', 'If our animals could talk, what would they be gossiping about?'),
  (23, 'fun', 'Which of us survives longer on a desert island, and why?'),
  (24, 'fun', 'What''s the worst haircut you''ve ever had?'),
  (25, 'fun', 'You get one ridiculous rule for our house. What is it?'),
  (26, 'fun', 'What''s your most useless talent?'),
  (27, 'fun', 'If I were a snack, which snack would I be?'),
  (28, 'fun', 'What song would play every time you walk into a room?'),
  (29, 'fun', 'Which emoji is most me?'),
  (30, 'fun', 'We win a million shillings but have to spend it by midnight. Go!'),
  (31, 'fun', 'What''s the strangest food combination you secretly enjoy?'),
  (32, 'fun', 'If we started a band, what are we called and what do you play?'),
  (33, 'flirty', 'What was I wearing the last time you couldn''t stop looking at me?'),
  (34, 'flirty', 'What''s the first thing you''d do if I walked in right now?'),
  (35, 'flirty', 'Which of my smiles gets you every time?'),
  (36, 'flirty', 'Describe our best kiss so far. Leave nothing out.'),
  (37, 'flirty', 'What''s something I do that I don''t know is attractive?'),
  (38, 'flirty', 'If you had to win me over again from scratch, what''s your opening line?'),
  (39, 'flirty', 'Where''s your favourite place to be kissed?'),
  (40, 'flirty', 'What''s a message from me that made you blush?'),
  (41, 'flirty', 'What would you dare me to do on our next date?'),
  (42, 'flirty', 'Which of us is the bigger flirt? Give evidence.'),
  (43, 'flirty', 'What scent on me drives you a little crazy?'),
  (44, 'flirty', 'What went through your mind the first time we touched?'),
  (45, 'flirty', 'You get a whole evening of my attention. What''s the plan?'),
  (46, 'flirty', 'What''s the best compliment you''ve held back from giving me?'),
  (47, 'flirty', 'What could I whisper to you in a crowded room?'),
  (48, 'flirty', 'What''s one outfit you''d love to see me in?'),
  (49, 'intimate', 'What kind of touch makes you feel most loved?'),
  (50, 'intimate', 'When have you felt closest to me this month?'),
  (51, 'intimate', 'What helps you relax completely when we''re alone together?'),
  (52, 'intimate', 'Is there something new you''d like us to try, and what draws you to it?'),
  (53, 'intimate', 'What do you love most about falling asleep next to me?'),
  (54, 'intimate', 'What''s a moment between us you replay when you miss me?'),
  (55, 'intimate', 'How do you like me to show that I want you?'),
  (56, 'intimate', 'What makes you feel desired?'),
  (57, 'intimate', 'What would you like more of when it''s just the two of us?'),
  (58, 'intimate', 'What do you wish I knew about what you enjoy?'),
  (59, 'intimate', 'What makes a hug from me feel different from anyone else''s?'),
  (60, 'intimate', 'What''s a small thing I do in private that means a lot to you?'),
  (61, 'intimate', 'When is it hardest for you to let your guard down with me?'),
  (62, 'intimate', 'What would a slow, unhurried night together look like?'),
  (63, 'intimate', 'What''s something you were shy to tell me, and now you''re not?'),
  (64, 'intimate', 'How can I make you feel more at ease in your own skin?')
) as v(n, category, text)
where not exists (select 1 from public.questions q where q.text = v.text)
order by v.n;

-- ---------------------------------------------------------------------------
-- Who can call what, and live updates
-- ---------------------------------------------------------------------------

revoke execute on function public.get_jar() from public, anon;
revoke execute on function public.pull_jar_note() from public, anon;
revoke execute on function public.send_surprise(text) from public, anon;
revoke execute on function public.see_surprises() from public, anon;
revoke execute on function public.maybe_surprise_coupon() from public, anon;
grant execute on function public.get_jar() to authenticated;
grant execute on function public.pull_jar_note() to authenticated;
grant execute on function public.send_surprise(text) to authenticated;
grant execute on function public.see_surprises() to authenticated;
grant execute on function public.maybe_surprise_coupon() to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['jar_notes', 'surprises'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- Lets the app see the new tables and columns straight away.
notify pgrst, 'reload schema';
