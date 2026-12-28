-- Run once for existing installations. This only extends the allowed record
-- kinds. Existing owner RLS policies and permissions remain unchanged.
begin;
alter table public.tracker_records drop constraint if exists tracker_records_kind_check;
alter table public.tracker_records add constraint tracker_records_kind_check
  check (kind in ('profile','goal','check','day','review','workout_plan','workout','food','saved_meal','body','metric','habit','habit_log','subject','schedule','attendance','assignment','exam','project','task','coding','expense','budget','assistant_job'));
commit;
