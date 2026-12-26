-- Late check-ins: a rose, thorn and bud shared on a later day says which day it was for.
-- Never includes what was written.
-- Safe to run more than once. Run after daily.sql.

create or replace function public.on_checkin()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_partner_done boolean;
  -- Days follow Nairobi time, where you both live.
  v_today date := (now() at time zone 'Africa/Nairobi')::date;
  v_what text;
begin
  select exists (
    select 1 from public.checkins where couple_id = new.couple_id and day = new.day and user_id <> new.user_id
  ) into v_partner_done;

  v_what := case
    when new.day >= v_today then 'Shared their rose, thorn and bud'
    when new.day = v_today - 1 then 'Shared a late rose, thorn and bud for yesterday'
    when new.day > v_today - 7 then 'Shared a late rose, thorn and bud for ' || to_char(new.day, 'FMDay')
    else 'Shared a late rose, thorn and bud for ' || to_char(new.day, 'Dy FMDD Mon')
  end;

  perform public.notify_partner(
    new.user_id,
    v_what || case when v_partner_done then '. Come and read both 🌹' else '. Share yours to read it 🌹' end,
    '/checkin'
  );
  return new;
end $$;
