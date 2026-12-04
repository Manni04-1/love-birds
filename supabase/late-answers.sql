-- Late answers: a daily question answered on a later day says which day it was for.
-- Safe to run more than once. Run after notifications.sql.

create or replace function public.on_question_answered()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_partner_answered boolean;
  v_which text;
begin
  select exists (
    select 1 from public.answers
    where couple_id = new.couple_id and day = new.day and user_id <> new.user_id
  ) into v_partner_answered;

  -- Days follow Nairobi time, where you both live.
  v_which := case
    when new.day >= (now() at time zone 'Africa/Nairobi')::date then 'today''s question'
    when new.day = (now() at time zone 'Africa/Nairobi')::date - 1 then 'yesterday''s question'
    else to_char(new.day, 'FMDay') || '''s question'
  end;

  perform public.notify_partner(
    new.user_id,
    case when v_partner_answered
      then 'Answered ' || v_which || '. Come and see both answers 💞'
      else 'Answered ' || v_which || '. Your turn!'
    end,
    '/question'
  );
  return new;
end $$;
