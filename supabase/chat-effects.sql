-- Love Birds: send a chat message with an effect (hearts, confetti, kisses or stars filling the screen).
-- Run this in the Supabase SQL Editor after chat-extras.sql. It is safe to run more than once.

alter table public.messages add column if not exists effect text;

do $$
begin
  alter table public.messages add constraint messages_effect_check
    check (effect is null or effect in ('hearts', 'confetti', 'kisses', 'stars'));
exception when duplicate_object then null;
end $$;

-- Lets the app see the new column straight away.
notify pgrst, 'reload schema';
