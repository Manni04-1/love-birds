-- Love Birds: loud and whispered messages, secret messages you scratch off to see, hugs and thumb kisses.
-- Run this in the Supabase SQL Editor after talk-cards.sql. It is safe to run more than once.

-- ---------------------------------------------------------------------------
-- Loud, whispered and secret messages
-- ---------------------------------------------------------------------------

alter table public.messages add column if not exists tone text;
alter table public.messages add column if not exists secret boolean not null default false;
alter table public.messages add column if not exists revealed_at timestamptz;

do $$
begin
  alter table public.messages add constraint messages_tone_check
    check (tone is null or tone in ('loud', 'whisper'));
exception when duplicate_object then null;
end $$;

-- What a notification says about a message. A secret stays a secret, and a hug says it's a hug.
create or replace function public.message_note(p_body text, p_audio text, p_sticker text, p_image text, p_tone text, p_secret boolean, p_private boolean)
returns text language sql immutable as $$
  select case
    when p_private then 'New message 💌'
    when coalesce(p_secret, false) then case when p_image is not null then 'Sent you a secret photo 🙈 Scratch it to see it' else 'Sent you a secret 🙈 Scratch it to see it' end
    when p_sticker like 'hug:%' then 'Sent you a hug 🤗'
    when p_body is not null and p_tone = 'loud' then '📣 ' || left(p_body, 160)
    when p_body is not null and p_tone = 'whisper' then '🤫 psst… ' || left(p_body, 160)
    else public.message_preview(p_body, p_audio, p_sticker, false)
  end
$$;

create or replace function public.on_message_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.deliver_at is not null and new.deliver_at > now() then return new; end if;
  perform public.notify_partner(
    new.sender_id,
    public.message_note(new.body, new.audio_path, new.sticker, new.image_path, new.tone, new.secret, public.partner_private(new.sender_id)),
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
    select id, sender_id, body, audio_path, sticker, image_path, tone, secret from public.messages
    where deliver_at is not null and delivered_at is null and deliver_at <= now() and unsent_at is null
    order by deliver_at
    for update skip locked
  loop
    update public.messages set delivered_at = now() where id = r.id;
    perform public.notify_partner(
      r.sender_id,
      public.message_note(r.body, r.audio_path, r.sticker, r.image_path, r.tone, r.secret, public.partner_private(r.sender_id)),
      '/chat'
    );
    n := n + 1;
  end loop;
  return n;
end $$;

-- Scratching off a secret your partner sent. They get a notification that you've opened it.
create or replace function public.reveal_message(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sender uuid;
begin
  update public.messages set revealed_at = now()
  where id = p_id and couple_id = public.my_couple_id() and sender_id <> auth.uid()
    and secret and revealed_at is null and unsent_at is null
    and (deliver_at is null or deliver_at <= now())
  returning sender_id into v_sender;
  if v_sender is not null then
    perform public.notify_partner(auth.uid(), 'Scratched off your secret 🙈', '/chat');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Thumb kiss: let your partner know you're waiting with your thumb on the screen
-- ---------------------------------------------------------------------------

create or replace function public.call_for_thumb_kiss()
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_couple_id() is null then raise exception 'Link up with your partner first.'; end if;
  perform public.notify_partner(auth.uid(), 'Is holding a thumb to the screen for you 👍 Come and put yours there too', '/chat?thumb=1');
end $$;

revoke execute on function public.message_note(text, text, text, text, text, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.reveal_message(uuid) from public, anon;
grant execute on function public.reveal_message(uuid) to authenticated;
revoke execute on function public.call_for_thumb_kiss() from public, anon;
grant execute on function public.call_for_thumb_kiss() to authenticated;

-- Lets the app see the new columns and functions straight away.
notify pgrst, 'reload schema';
