-- Love Birds: IOUs for missed dailies.
-- Run this once: Dashboard > SQL Editor > New query > paste > Run. It is safe to run again.
--
-- When you've both switched IOUs on in Settings, every daily you miss (the daily question,
-- your rose, thorn and bud, a photo of the day, your mood) becomes an IOU slip in your jar.
-- You can pay a slip back for up to 7 days by doing that day's task late. Each of you gets
-- 2 free passes a month, used up automatically on the first days you miss. Your partner can
-- forgive slips with a kiss, or, once you owe 3 or more, pick a forfeit for you. A forfeit is
-- a love coupon from you to them, and it clears those slips once you've made it happen.

-- ---------------------------------------------------------------------------
-- Switching IOUs on
-- ---------------------------------------------------------------------------

-- The first day that counts for you, or null while IOUs are off for you.
-- IOUs count from the later of your two dates, so nobody owes anything from before you both said yes.
alter table public.profiles add column if not exists iou_from date;

-- Which dailies count. Shared by the two of you.
alter table public.couples add column if not exists iou_kinds text[] not null
  default array['question', 'checkin', 'photo', 'mood'];
alter table public.couples drop constraint if exists couples_iou_kinds_check;
alter table public.couples add constraint couples_iou_kinds_check
  check (iou_kinds <@ array['question', 'checkin', 'photo', 'mood']::text[] and cardinality(iou_kinds) between 1 and 4);

-- Slips your partner forgave, or bundled into a forfeit.
create table if not exists public.iou_clears (
  couple_id uuid not null references public.couples on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  kind text not null check (kind in ('question', 'checkin', 'photo', 'mood')),
  how text not null check (how in ('forgiven', 'forfeit')),
  coupon_id uuid references public.coupons on delete set null,
  by_user uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (couple_id, user_id, day, kind)
);

alter table public.iou_clears enable row level security;
drop policy if exists "couple reads iou clears" on public.iou_clears;
create policy "couple reads iou clears" on public.iou_clears for select to authenticated
  using (couple_id = public.my_couple_id());
revoke insert, update, delete on public.iou_clears from anon, authenticated;

-- A forfeit can't be taken back like an ordinary coupon: it has to be made to happen.
drop policy if exists "take back an unused coupon" on public.coupons;
create policy "take back an unused coupon" on public.coupons for delete to authenticated
  using (
    from_user = auth.uid() and redeemed_at is null
    and not exists (select 1 from public.iou_clears c where c.coupon_id = coupons.id)
  );

-- ---------------------------------------------------------------------------
-- Quiet inserts: paying back last Tuesday's mood shouldn't tell your partner
-- you're "feeling 😊 today". The IOU functions send their own notification instead.
-- Same as engage.sql, plus the quiet check at the top.
-- ---------------------------------------------------------------------------

create or replace function public.notify_partner(p_sender uuid, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid;
  v_name text;
  v_bubble text;
  v_token text;
  v_nickname text;
begin
  if coalesce(current_setting('lovebirds.quiet', true), '') = '1' then return; end if;

  select couple_id, name, bubble into v_couple, v_name, v_bubble from public.profiles where id = p_sender;
  if v_couple is null then return; end if;

  select push_token, nullif(trim(partner_nickname), '') into v_token, v_nickname from public.profiles
  where couple_id = v_couple and id <> p_sender;

  perform public.push_to(
    v_token,
    case v_bubble when 'hearts' then '💖 ' when 'roses' then '🌹 ' else '💌 ' end || coalesce(v_nickname, v_name),
    p_body,
    p_url
  );
end $$;

revoke execute on function public.notify_partner(uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.iou_kind_label(p_kind text)
returns text language sql immutable as $$
  select case p_kind
    when 'question' then 'question'
    when 'checkin' then 'rose, thorn and bud'
    when 'photo' then 'photo of the day'
    when 'mood' then 'mood'
    else p_kind end;
$$;

-- The day IOUs started counting for the two of you, or null while either of you has them off.
create or replace function public.iou_since(p_couple uuid)
returns date language sql stable security definer set search_path = public as $$
  select case when count(*) = 2 and count(iou_from) = 2 then max(iou_from) end
  from public.profiles where couple_id = p_couple;
$$;

-- Whether someone did a daily on a day.
create or replace function public.iou_done(p_couple uuid, p_user uuid, p_day date, p_kind text)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'question' then exists (select 1 from public.answers where couple_id = p_couple and user_id = p_user and day = p_day)
    when 'checkin' then exists (select 1 from public.checkins where couple_id = p_couple and user_id = p_user and day = p_day)
    when 'photo' then exists (select 1 from public.daily_photos where couple_id = p_couple and user_id = p_user and day = p_day)
    when 'mood' then exists (select 1 from public.moods where couple_id = p_couple and user_id = p_user and day = p_day)
    else true end;
$$;

-- One person's jar: the slips they owe from the last 7 days, the days a free pass covered,
-- and the passes left this month. p_today is the phone's date, so the day ends at local midnight.
create or replace function public.iou_jar(p_couple uuid, p_user uuid, p_since date, p_kinds text[], p_today date)
returns jsonb language sql stable security definer set search_path = public as $$
  with days as (
    select d::date as day
    from generate_series(greatest(p_since, date_trunc('month', p_today - 7)::date), p_today - 1, interval '1 day') d
  ),
  missed as (
    select days.day, k.kind, c.how, c.coupon_id, cp.title as coupon_title, cp.emoji as coupon_emoji
    from days
    cross join unnest(p_kinds) as k(kind)
    left join public.iou_clears c on c.couple_id = p_couple and c.user_id = p_user and c.day = days.day and c.kind = k.kind
    left join public.coupons cp on cp.id = c.coupon_id
    where not public.iou_done(p_couple, p_user, days.day, k.kind)
      and c.how is distinct from 'forgiven'
      and not (c.how = 'forfeit' and cp.done_at is not null)
  ),
  -- A forfeit whose coupon was taken back no longer counts as a forfeit.
  missed_clean as (
    select day, kind, case when how = 'forfeit' and coupon_id is not null then coupon_id end as coupon_id,
           case when how = 'forfeit' and coupon_id is not null then coupon_title end as coupon_title,
           case when how = 'forfeit' and coupon_id is not null then coupon_emoji end as coupon_emoji
    from missed
  ),
  missed_days as (select distinct day from missed_clean),
  passed as (
    select day from (
      select day, row_number() over (partition by date_trunc('month', day) order by day) as n from missed_days
    ) x where n <= 2
  ),
  owed as (
    select m.* from missed_clean m
    where m.day >= p_today - 7 and m.day not in (select day from passed)
  )
  select jsonb_build_object(
    'owed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', day, 'kind', kind,
        'forfeit', case when coupon_id is not null then jsonb_build_object('id', coupon_id, 'title', coupon_title, 'emoji', coupon_emoji) end
      ) order by day desc, kind) from owed), '[]'::jsonb),
    'passed', coalesce((select jsonb_agg(day order by day desc) from passed where day >= p_today - 7), '[]'::jsonb),
    'passes_left', 2 - (select count(*) from passed where date_trunc('month', day) = date_trunc('month', p_today::timestamp))
  );
$$;

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Both jars, plus whether each of you has IOUs on.
create or replace function public.get_ious(p_today date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_me uuid := auth.uid();
  v_them uuid := public.my_partner_id();
  v_since date;
  v_kinds text[];
  v_me_on boolean;
  v_them_on boolean;
begin
  if v_couple is null or v_them is null then return jsonb_build_object('active', false); end if;
  v_since := public.iou_since(v_couple);
  select iou_kinds into v_kinds from public.couples where id = v_couple;
  select iou_from is not null into v_me_on from public.profiles where id = v_me;
  select iou_from is not null into v_them_on from public.profiles where id = v_them;
  return jsonb_build_object(
    'active', v_since is not null,
    'since', v_since,
    'kinds', to_jsonb(v_kinds),
    'me_on', coalesce(v_me_on, false),
    'partner_on', coalesce(v_them_on, false),
    'me', case when v_since is not null then public.iou_jar(v_couple, v_me, v_since, v_kinds, p_today) end,
    'partner', case when v_since is not null then public.iou_jar(v_couple, v_them, v_since, v_kinds, p_today) end
  );
end $$;

-- Switches IOUs on (counting from p_from, normally tomorrow) or off for you.
create or replace function public.set_iou(p_on boolean, p_from date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_partner_on boolean;
begin
  if v_couple is null then raise exception 'Link with your partner first.'; end if;
  if p_on and (p_from is null or p_from < current_date or p_from > current_date + 2) then
    raise exception 'IOUs start counting from tomorrow.';
  end if;
  update public.profiles set iou_from = case when p_on then p_from end where id = auth.uid();
  select iou_from is not null into v_partner_on from public.profiles where couple_id = v_couple and id <> auth.uid();
  if p_on then
    perform public.notify_partner(auth.uid(),
      case when v_partner_on
        then 'Switched IOUs on too. Missed dailies count from tomorrow 🫣'
        else 'Wants IOUs for missed dailies. Switch them on in Settings if you''re in 🫣' end,
      '/settings');
  end if;
end $$;

-- Changes which dailies count, for both of you.
create or replace function public.set_iou_kinds(p_kinds text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'Link with your partner first.'; end if;
  if coalesce(cardinality(p_kinds), 0) = 0 then raise exception 'Keep at least one daily.'; end if;
  update public.couples set iou_kinds = (select array_agg(distinct k order by k) from unnest(p_kinds) k)
  where id = public.my_couple_id();
end $$;

-- Pays back one slip by doing that day's daily late. p_data holds what you'd normally enter:
-- question {question_id, body}, checkin {rose, thorn, bud}, photo {path, caption}, mood {emoji, word}.
create or replace function public.pay_iou(p_day date, p_kind text, p_today date, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_me uuid := auth.uid();
  v_since date;
  v_left int;
begin
  if v_couple is null then raise exception 'Link with your partner first.'; end if;
  if abs(p_today - current_date) > 1 then raise exception 'Check the date on your phone.'; end if;
  v_since := public.iou_since(v_couple);
  if v_since is null then raise exception 'IOUs are switched off.'; end if;
  if p_day < greatest(v_since, p_today - 7) or p_day >= p_today then
    raise exception 'That IOU can''t be paid back any more.';
  end if;
  if public.iou_done(v_couple, v_me, p_day, p_kind) then return; end if;

  perform set_config('lovebirds.quiet', '1', true);
  if p_kind = 'question' then
    if coalesce(trim(p_data->>'body'), '') = '' then raise exception 'Write something first. Even one line is perfect.'; end if;
    insert into public.answers (couple_id, day, question_id, user_id, body)
    values (v_couple, p_day, (p_data->>'question_id')::int, v_me, trim(p_data->>'body'));
  elsif p_kind = 'checkin' then
    if coalesce(trim(p_data->>'rose'), '') = '' then raise exception 'Start with your rose: the best bit of that day.'; end if;
    insert into public.checkins (couple_id, day, user_id, rose, thorn, bud)
    values (v_couple, p_day, v_me, trim(p_data->>'rose'), nullif(trim(p_data->>'thorn'), ''), nullif(trim(p_data->>'bud'), ''));
  elsif p_kind = 'photo' then
    if coalesce(p_data->>'path', '') = '' then raise exception 'Pick a photo first.'; end if;
    if split_part(p_data->>'path', '/', 1) <> v_couple::text then raise exception 'That photo isn''t yours.'; end if;
    insert into public.daily_photos (couple_id, day, user_id, photo_path, caption)
    values (v_couple, p_day, v_me, p_data->>'path', nullif(trim(p_data->>'caption'), ''));
  elsif p_kind = 'mood' then
    if coalesce(p_data->>'emoji', '') = '' then raise exception 'Pick how you felt.'; end if;
    insert into public.moods (couple_id, user_id, day, emoji, word)
    values (v_couple, v_me, p_day, p_data->>'emoji', nullif(trim(p_data->>'word'), ''));
  else
    raise exception 'Unknown daily.';
  end if;
  perform set_config('lovebirds.quiet', '', true);

  select jsonb_array_length(public.iou_jar(v_couple, v_me, v_since, (select iou_kinds from public.couples where id = v_couple), p_today)->'owed')
  into v_left;
  perform public.notify_partner(v_me,
    'Paid back ' || to_char(p_day, 'FMDay') || '''s ' || public.iou_kind_label(p_kind) ||
    case when v_left = 0 then '. All square now 🫶' else ' 🫶' end,
    '/iou');
end $$;

-- Forgives some of your partner's slips (all of them when p_days is null), with a kiss.
create or replace function public.forgive_ious(p_days date[], p_kinds text[], p_today date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_them uuid := public.my_partner_id();
  v_since date := public.iou_since(v_couple);
  v_jar jsonb;
  v_n int;
begin
  if v_since is null then raise exception 'IOUs are switched off.'; end if;
  if p_days is null then
    v_jar := public.iou_jar(v_couple, v_them, v_since, (select iou_kinds from public.couples where id = v_couple), p_today);
    select array_agg((s->>'day')::date), array_agg(s->>'kind') into p_days, p_kinds from jsonb_array_elements(v_jar->'owed') s;
  end if;
  v_n := coalesce(cardinality(p_days), 0);
  if v_n = 0 then return; end if;
  if v_n <> cardinality(p_kinds) then raise exception 'Something went wrong. Try again.'; end if;

  insert into public.iou_clears (couple_id, user_id, day, kind, how, coupon_id, by_user)
  select v_couple, v_them, d, k, 'forgiven', null, auth.uid()
  from unnest(p_days, p_kinds) as x(d, k)
  on conflict (couple_id, user_id, day, kind) do update set how = 'forgiven', coupon_id = null, by_user = auth.uid(), created_at = now();

  perform public.notify_partner(auth.uid(),
    case when v_n = 1 then 'Forgave your IOU 💋' else 'Forgave ' || v_n || ' of your IOUs 💋' end, '/iou');
end $$;

-- Picks a forfeit for 3 or more of your partner's slips. It becomes a love coupon from them to
-- you, and the slips clear once they've made it happen.
create or replace function public.give_forfeit(p_days date[], p_kinds text[], p_title text, p_emoji text, p_today date)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
  v_them uuid := public.my_partner_id();
  v_since date := public.iou_since(v_couple);
  v_owed jsonb;
  v_free int;
  v_id uuid;
begin
  if v_since is null then raise exception 'IOUs are switched off.'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Pick a forfeit first.'; end if;
  if coalesce(cardinality(p_days), 0) < 3 or cardinality(p_days) <> cardinality(p_kinds) then
    raise exception 'Forfeits are for 3 IOUs or more.';
  end if;

  -- Only slips they really owe and that aren't already in a forfeit.
  v_owed := public.iou_jar(v_couple, v_them, v_since, (select iou_kinds from public.couples where id = v_couple), p_today)->'owed';
  select count(*) into v_free
  from unnest(p_days, p_kinds) as x(d, k)
  where exists (
    select 1 from jsonb_array_elements(v_owed) s
    where (s->>'day')::date = x.d and s->>'kind' = x.k and s->'forfeit' = 'null'::jsonb
  );
  if v_free < 3 then raise exception 'Forfeits are for 3 IOUs or more.'; end if;

  perform set_config('lovebirds.quiet', '1', true);
  insert into public.coupons (couple_id, from_user, title, emoji, note)
  values (v_couple, v_them, left(trim(p_title), 80), nullif(left(coalesce(p_emoji, ''), 16), ''),
          'A forfeit for ' || cardinality(p_days) || ' missed dailies. Make it happen to clear them.')
  returning id into v_id;
  perform set_config('lovebirds.quiet', '', true);

  insert into public.iou_clears (couple_id, user_id, day, kind, how, coupon_id, by_user)
  select v_couple, v_them, d, k, 'forfeit', v_id, auth.uid()
  from unnest(p_days, p_kinds) as x(d, k)
  on conflict (couple_id, user_id, day, kind) do update set how = 'forfeit', coupon_id = v_id, by_user = auth.uid(), created_at = now();

  perform public.notify_partner(auth.uid(),
    'Picked a forfeit for your IOUs: ' || coalesce(nullif(p_emoji, '') || ' ', '') || trim(p_title) || ' 🎟️', '/iou');
  return v_id;
end $$;

revoke execute on function public.iou_since(uuid) from public, anon, authenticated;
revoke execute on function public.iou_done(uuid, uuid, date, text) from public, anon, authenticated;
revoke execute on function public.iou_jar(uuid, uuid, date, text[], date) from public, anon, authenticated;
revoke execute on function public.get_ious(date) from public, anon;
revoke execute on function public.set_iou(boolean, date) from public, anon;
revoke execute on function public.set_iou_kinds(text[]) from public, anon;
revoke execute on function public.pay_iou(date, text, date, jsonb) from public, anon;
revoke execute on function public.forgive_ious(date[], text[], date) from public, anon;
revoke execute on function public.give_forfeit(date[], text[], text, text, date) from public, anon;
grant execute on function public.get_ious(date) to authenticated;
grant execute on function public.set_iou(boolean, date) to authenticated;
grant execute on function public.set_iou_kinds(text[]) to authenticated;
grant execute on function public.pay_iou(date, text, date, jsonb) to authenticated;
grant execute on function public.forgive_ious(date[], text[], date) to authenticated;
grant execute on function public.give_forfeit(date[], text[], text, text, date) to authenticated;

-- So both phones see a slip disappear as soon as it's forgiven.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'iou_clears') then
    alter publication supabase_realtime add table public.iou_clears;
  end if;
end $$;
