-- Run once in the Supabase SQL Editor. Personal records are private per user.
create table if not exists public.tracker_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('profile','goal','check','day','review','workout_plan','workout','food','saved_meal','body','metric','habit','habit_log','subject','schedule','attendance','assignment','exam','project','task','coding','expense','budget','assistant_job')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  deleted boolean not null default false,
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists public.tracker_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  result jsonb not null,
  primary key (user_id, operation_id)
);
alter table public.tracker_records enable row level security;
alter table public.tracker_receipts enable row level security;
drop policy if exists own_records on public.tracker_records;
create policy own_records on public.tracker_records for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_receipts on public.tracker_receipts;
create policy own_receipts on public.tracker_receipts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.tracker_records, public.tracker_receipts from anon;
grant select, insert, update on public.tracker_records, public.tracker_receipts to authenticated;

-- Compare revisions and record the operation receipt in one transaction.
-- Retrying the same operation after a lost response is safe.
create or replace function public.apply_tracker_operation(
  p_operation_id uuid, p_id uuid, p_kind text, p_data jsonb,
  p_deleted boolean, p_base_revision bigint
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  existing public.tracker_records%rowtype;
  saved public.tracker_records%rowtype;
  receipt jsonb;
  answer jsonb;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));
  select result into receipt from public.tracker_receipts
    where user_id = uid and operation_id = p_operation_id;
  if found then return receipt; end if;
  select * into existing from public.tracker_records where user_id = uid and id = p_id;
  if (found and existing.revision <> p_base_revision) or (not found and p_base_revision <> 0) then
    return jsonb_build_object('status', 'conflict', 'record',
      case when existing.id is null then null else to_jsonb(existing) end);
  end if;
  if existing.id is not null and existing.kind <> p_kind then raise exception 'Record kind cannot change'; end if;
  insert into public.tracker_records (user_id,id,kind,data,deleted,revision,updated_at)
    values (uid,p_id,p_kind,p_data,p_deleted,p_base_revision + 1,now())
    on conflict (user_id,id) do update set data = excluded.data, deleted = excluded.deleted,
      revision = excluded.revision, updated_at = excluded.updated_at
    returning * into saved;
  answer := jsonb_build_object('status','ok','record',to_jsonb(saved));
  insert into public.tracker_receipts(user_id,operation_id,result) values(uid,p_operation_id,answer);
  return answer;
end;
$$;
revoke all on function public.apply_tracker_operation(uuid,uuid,text,jsonb,boolean,bigint) from public, anon;
grant execute on function public.apply_tracker_operation(uuid,uuid,text,jsonb,boolean,bigint) to authenticated;
