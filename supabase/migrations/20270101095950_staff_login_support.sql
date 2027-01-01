-- the login history stays after an account is removed
alter table public.login_events drop constraint login_events_user_id_fkey;

-- counted before the code is checked, in one statement, so parallel guesses cannot slip past the lock
create function public.device_attempt(p_hash text) returns uuid language sql security definer set search_path = '' as $$
  update public.devices set
    tries = case when tries >= 4 then 0 else tries + 1 end,
    locked_until = case when tries >= 4 then now() + interval '15 minutes' end
  where secret_hash = p_hash and (locked_until is null or locked_until < now())
  returning tenant_id;
$$;
revoke execute on function public.device_attempt(text) from public, anon, authenticated;
grant execute on function public.device_attempt(text) to service_role;

create or replace function public.team() returns table (user_id uuid, email text, role text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(e.name || ' (موظف)', u.email)::text, m.role
  from public.members m join auth.users u on u.id = m.user_id
  left join public.employees e on e.user_id = m.user_id
  where private.has_role(m.tenant_id, array['owner'])
  order by m.role, 2;
$$;

create or replace function public.set_member_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_role not in ('department','cashier','support') then
    raise exception 'bad role' using errcode = '22023';
  end if;
  update public.members set role = p_role
  where user_id = p_user and role <> 'owner' and private.has_role(tenant_id, array['owner']);
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.employees set app_role = p_role where user_id = p_user;
end $$;
