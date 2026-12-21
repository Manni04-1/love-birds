-- Love Birds: each of you has your own pins in the chat.
-- Run this in the Supabase SQL Editor after more-questions.sql. It is safe to run more than once.

-- Who pinned a message and when: {"<user id>": "<time>"}. Both of you can pin the same message.
-- pinned_at and pinned_by stay as the latest of those pins, so pinned messages are quick to find.
alter table public.messages add column if not exists pins jsonb not null default '{}';

-- Pins made before this go to whoever pinned them.
update public.messages
set pins = jsonb_build_object(coalesce(pinned_by, sender_id), pinned_at)
where pinned_at is not null and pins = '{}';

-- Pinning and unpinning only ever touches your own pin.
create or replace function public.pin_message(p_id uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_pins jsonb;
  v_by uuid;
  v_at timestamptz;
begin
  select pins into v_pins from public.messages
  where id = p_id and couple_id = public.my_couple_id()
    and (sender_id = auth.uid() or deliver_at is null or deliver_at <= now())
    and (not p_pin or unsent_at is null)
  for update;
  if not found then raise exception 'That message can''t be pinned.'; end if;

  v_pins := v_pins - auth.uid()::text;
  if p_pin then v_pins := v_pins || jsonb_build_object(auth.uid(), now()); end if;
  select key::uuid, value::timestamptz into v_by, v_at from jsonb_each_text(v_pins) order by value::timestamptz desc limit 1;

  update public.messages set pins = v_pins, pinned_at = v_at, pinned_by = v_by where id = p_id;
end $$;

revoke execute on function public.pin_message(uuid, boolean) from public, anon;
grant execute on function public.pin_message(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
