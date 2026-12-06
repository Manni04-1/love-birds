-- Love Birds: talk about a daily question in the chat.
-- Run this in the Supabase SQL Editor after music.sql. It is safe to run more than once.

-- A daily question sent into the chat shows as a card with both answers. daily_day is the day it was for;
-- the question and answers are in the body.
alter table public.messages add column if not exists daily_day date;

-- Lets the app see the new column straight away.
notify pgrst, 'reload schema';
