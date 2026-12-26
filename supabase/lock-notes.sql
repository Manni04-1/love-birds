-- Love Birds: a little note left for your partner, waiting at the lock screen.
-- Run this in the Supabase SQL Editor after late-checkins.sql. It is safe to run more than once.

-- One waiting note each. Leaving another replaces the last one.
create table if not exists public.lock_notes (
  from_user uuid primary key references auth.users on delete cascade,
  couple_id uuid not null references public.couples on delete cascade,
  id uuid not null default gen_random_uuid(),
  body text not null check (char_length(btrim(body)) between 1 and 140),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists lock_notes_couple_idx on public.lock_notes (couple_id);

alter table public.lock_notes enable row level security;
drop policy if exists "couple reads lock notes" on public.lock_notes;
create policy "couple reads lock notes" on public.lock_notes for select to authenticated
  using (couple_id = public.my_couple_id());
revoke insert, update, delete on public.lock_notes from anon, authenticated;
revoke all on public.lock_notes from anon;

-- Leaves a note. It sends no notification: finding it is the surprise.
create or replace function public.leave_lock_note(p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := public.my_couple_id();
begin
  if v_couple is null then raise exception 'Link with your partner first.'; end if;
  insert into public.lock_notes (from_user, couple_id, body) values (auth.uid(), v_couple, btrim(p_body))
  on conflict (from_user) do update
    set couple_id = excluded.couple_id, id = gen_random_uuid(), body = excluded.body, created_at = now(), seen_at = null;
end $$;

-- Takes your note back, as long as it hasn't been read.
create or replace function public.take_back_lock_note()
returns void language sql security definer set search_path = public as $$
  delete from public.lock_notes where from_user = auth.uid() and seen_at is null;
$$;

-- Marks your partner's note as read. The id makes sure it's the one you saw, not one left since.
create or replace function public.see_lock_note(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.lock_notes set seen_at = now()
  where id = p_id and couple_id = public.my_couple_id() and from_user <> auth.uid() and seen_at is null;
$$;

revoke execute on function public.leave_lock_note(text) from public, anon;
revoke execute on function public.take_back_lock_note() from public, anon;
revoke execute on function public.see_lock_note(uuid) from public, anon;
grant execute on function public.leave_lock_note(text) to authenticated;
grant execute on function public.take_back_lock_note() to authenticated;
grant execute on function public.see_lock_note(uuid) to authenticated;

-- Lets the app see the new table straight away.
notify pgrst, 'reload schema';
