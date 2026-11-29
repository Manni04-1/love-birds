-- Love Birds: talk deck cards in the chat, and marks on the cards you've talked about.
-- Run this in the Supabase SQL Editor after chat-effects.sql. It is safe to run more than once.

-- A card sent into the chat shows as a card your partner can answer. talk_card is its deck.
alter table public.messages add column if not exists talk_card text;

do $$
begin
  alter table public.messages add constraint messages_talk_card_check
    check (talk_card is null or talk_card in ('light', 'deep', 'flirty', 'erotic'));
exception when duplicate_object then null;
end $$;

-- The cards you've talked about, shared by you both. A card is marked when it's sent to the chat,
-- or when either of you taps "We talked about this". card_key is a short fingerprint of the question.
create table if not exists public.talk_talked (
  couple_id uuid not null references public.couples on delete cascade,
  level text not null check (level in ('light', 'deep', 'flirty', 'erotic')),
  card_key text not null check (char_length(card_key) between 1 and 40),
  marked_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (couple_id, level, card_key)
);

-- Both of you see the marks, add them, and take them off again.
alter table public.talk_talked enable row level security;
drop policy if exists "couple reads talked cards" on public.talk_talked;
create policy "couple reads talked cards" on public.talk_talked for select to authenticated
  using (couple_id = public.my_couple_id());
drop policy if exists "mark a card talked about" on public.talk_talked;
create policy "mark a card talked about" on public.talk_talked for insert to authenticated
  with check (couple_id = public.my_couple_id() and marked_by = auth.uid());
drop policy if exists "unmark a talked card" on public.talk_talked;
create policy "unmark a talked card" on public.talk_talked for delete to authenticated
  using (couple_id = public.my_couple_id());
revoke update on public.talk_talked from anon, authenticated;
revoke all on public.talk_talked from anon;

-- Lets the app see the new column and table straight away.
notify pgrst, 'reload schema';
