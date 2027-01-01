create table public.logins (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants(id),
  user_id uuid not null,
  email text not null,
  role text not null,
  device text not null default '',
  created_at timestamptz not null default now()
);
create index on public.logins (tenant_id, created_at desc);
alter table public.logins enable row level security;
revoke all on public.logins from anon, authenticated;
grant select on public.logins to authenticated;
create policy read on public.logins for select to authenticated using (private.has_role(tenant_id, array['owner']));

create function public.record_login(p_device text) returns void
language sql security definer set search_path = '' as $$
  insert into public.logins (tenant_id, user_id, email, role, device)
  select m.tenant_id, m.user_id, coalesce(u.email, ''), m.role, left(coalesce(p_device, ''), 80)
  from public.members m join auth.users u on u.id = m.user_id
  where m.user_id = (select auth.uid());
$$;

create function public.team() returns table (user_id uuid, email text, role text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, m.role
  from public.members m join auth.users u on u.id = m.user_id
  where private.has_role(m.tenant_id, array['owner'])
  order by m.role, u.email;
$$;

create function public.set_member_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_role not in ('department','cashier','support') then
    raise exception 'bad role' using errcode = '22023';
  end if;
  update public.members set role = p_role
  where user_id = p_user and role <> 'owner' and private.has_role(tenant_id, array['owner']);
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

revoke execute on function public.record_login(text), public.team(), public.set_member_role(uuid, text) from public, anon;
grant execute on function public.record_login(text), public.team(), public.set_member_role(uuid, text) to authenticated;
