create table public.nexora_reports (
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null check (char_length(title) between 1 and 1800),
  saved_at bigint not null check (saved_at between 1 and 8640000000000000),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and payload ? 'id'
    and (payload->>'id') is not distinct from id::text
    and octet_length(payload::text) <= 512000
  ),
  primary key (owner, id)
);
create index nexora_recent on public.nexora_reports (owner, saved_at desc);
alter table public.nexora_reports enable row level security;
revoke all on public.nexora_reports from public, anon, authenticated;
grant select, insert, update, delete on public.nexora_reports to authenticated;
create policy own_reports on public.nexora_reports for all to authenticated
  using ((select auth.uid()) = owner)
  with check ((select auth.uid()) = owner);

create function public.nexora_check_capacity() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner::text, 0));
  if (select count(*) from public.nexora_reports where owner = new.owner) >= 100
    and not exists (select from public.nexora_reports where owner = new.owner and id = new.id)
  then
    raise exception 'report limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.nexora_check_capacity() from public, anon, authenticated;
create trigger nexora_capacity before insert on public.nexora_reports
  for each row execute function public.nexora_check_capacity();
