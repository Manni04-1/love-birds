-- Late photos: a photo of the day added on a later day says which day it was for.
-- Safe to run more than once. Run after daily.sql.

create or replace function public.on_daily_photo()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_partner_done boolean;
  -- Days follow Nairobi time, where you both live.
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
  v_what text;
begin
  select exists (
    select 1 from public.daily_photos where couple_id = new.couple_id and day = new.day and user_id <> new.user_id
  ) into v_partner_done;

  v_what := case
    when new.day >= v_today then 'Added their photo of the day'
    when new.day = v_today - 1 then 'Added a late photo for yesterday'
    when new.day > v_today - 7 then 'Added a late photo for ' || to_char(new.day, 'FMDay')
    else 'Added a late photo for ' || to_char(new.day, 'Dy FMDD Mon')
  end;

  perform public.notify_partner(
    new.user_id,
    v_what || case when v_partner_done then '. See both 📸' else '. Add yours to see it 📸' end,
    '/photo-of-the-day'
  );
  return new;
end $$;
