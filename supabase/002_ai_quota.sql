create table if not exists public.ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  requests integer not null,
  primary key(user_id, day)
);
alter table public.ai_daily_usage enable row level security;
revoke all on public.ai_daily_usage from anon, authenticated;
-- Only this function may increment usage. The limit is per user per UTC day.
create or replace function public.reserve_ai_request()
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n integer;
begin
  if uid is null then return false; end if;
  insert into public.ai_daily_usage(user_id,day,requests)
    values(uid,(now() at time zone 'UTC')::date,1)
    on conflict(user_id,day) do update set requests = public.ai_daily_usage.requests + 1
      where public.ai_daily_usage.requests < 20
    returning requests into n;
  return n is not null;
end;
$$;
revoke all on function public.reserve_ai_request() from public, anon;
grant execute on function public.reserve_ai_request() to authenticated;
