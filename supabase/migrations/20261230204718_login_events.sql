create table public.login_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  user_id uuid not null references auth.users(id),
  role text not null,
  platform text not null check (platform in ('android','windows')),
  device text not null default '',
  created_at timestamptz not null default now()
);
create index login_events_tenant_created on public.login_events (tenant_id, created_at desc);
create index login_events_user on public.login_events (user_id);
alter table public.login_events enable row level security;
create policy read on public.login_events for select to authenticated
  using (private.has_role(tenant_id, array['owner']));

create function public.record_login(p_platform text, p_device text default '')
returns void language plpgsql security definer set search_path to '' as $$
begin
  insert into public.login_events (tenant_id, user_id, role, platform, device)
  select tenant_id, user_id, role, p_platform, left(coalesce(p_device,''), 100)
  from public.members where user_id = (select auth.uid());
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;
revoke execute on function public.record_login(text, text) from public, anon;
grant execute on function public.record_login(text, text) to authenticated;
