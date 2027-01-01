alter table public.employees add column code integer,
  add column app_role text check (app_role in ('cashier','department','support')),
  add column active boolean not null default true,
  add column user_id uuid references auth.users(id) on delete set null;

create function private.set_employee_code() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text, 2));
  loop
    new.code := 100000 + floor(random() * 900000)::integer;
    exit when not exists (select 1 from public.employees where tenant_id = new.tenant_id and code = new.code);
  end loop;
  new.user_id := null;
  return new;
end $$;
create trigger employees_code before insert on public.employees for each row execute function private.set_employee_code();

do $$ declare e record; c integer; begin
  for e in select id, tenant_id from public.employees where code is null loop
    loop
      c := 100000 + floor(random() * 900000)::integer;
      exit when not exists (select 1 from public.employees where tenant_id = e.tenant_id and code = c);
    end loop;
    update public.employees set code = c where id = e.id;
  end loop;
end $$;
alter table public.employees alter column code set not null, add unique (tenant_id, code);
grant update (name, job, salary) on public.employees to authenticated;

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  name text not null default '',
  secret_hash text not null unique,
  tries integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
alter table public.devices enable row level security;
revoke all on public.devices from anon, authenticated;

create function public.register_device(p_name text) returns text language plpgsql security definer set search_path = '' as $$
declare t uuid; secret text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  select tenant_id into t from public.members where user_id = auth.uid() and role = 'owner';
  if t is null then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.devices (tenant_id, name, secret_hash)
  values (t, left(coalesce(p_name, ''), 80), encode(sha256(convert_to(secret, 'utf8')), 'hex'));
  return secret;
end $$;

create function public.staff_list() returns table (name text, code_hash text)
language sql stable security definer set search_path = '' as $$
  select e.name, encode(sha256(convert_to(e.code::text, 'utf8')), 'hex') from public.employees e
  where e.active and private.has_role(e.tenant_id, array['owner','cashier']);
$$;
revoke execute on function public.register_device(text), public.staff_list() from public, anon;
grant execute on function public.register_device(text), public.staff_list() to authenticated;

create table public.shifts (
  id uuid primary key,
  tenant_id uuid not null references public.tenants(id),
  employee_code integer not null,
  employee_name text not null,
  started_at timestamptz not null,
  closed_at timestamptz,
  total integer,
  invoices integer
);
create index on public.shifts (tenant_id, started_at desc);
alter table public.shifts enable row level security;
revoke all on public.shifts from anon, authenticated;
grant select, insert on public.shifts to authenticated;
grant update (closed_at, total, invoices) on public.shifts to authenticated;
create policy read on public.shifts for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy add on public.shifts for insert to authenticated with check (private.has_role(tenant_id, array['owner','cashier']));
create policy change on public.shifts for update to authenticated using (private.has_role(tenant_id, array['owner','cashier'])) with check (private.has_role(tenant_id, array['owner','cashier']));
alter table public.sales add column shift_id uuid, add column cashier_code integer;

create table public.categories (
  tenant_id uuid not null references public.tenants(id),
  name text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (tenant_id, name)
);
insert into public.categories (tenant_id, name)
  select t.id, x from public.tenants t cross join unnest(array['رجالي','حريمي','أطفالي']) x;
insert into public.categories (tenant_id, name) select distinct tenant_id, category from public.products on conflict do nothing;
alter table public.categories enable row level security;
revoke all on public.categories from anon, authenticated;
grant select, insert, delete on public.categories to authenticated;
create policy read on public.categories for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy add on public.categories for insert to authenticated with check (private.has_role(tenant_id, array['owner']));
create policy remove on public.categories for delete to authenticated using (private.has_role(tenant_id, array['owner']));

alter policy read on public.supplier_entries using (private.has_role(tenant_id, array['owner','department','cashier']));
alter policy add on public.supplier_entries with check (private.has_role(tenant_id, array['owner','cashier']));

create or replace function public.manager_add_stock(p_code integer, p_supplier text, p_category text, p_model text, p_color text,
  p_cost integer, p_price integer, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t uuid; who text; p public.products; r uuid := gen_random_uuid(); cost integer := p_cost;
begin
  select tenant_id, role into t, who from public.members where user_id = auth.uid() and role in ('owner','cashier');
  if t is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 or exists (
    select 1 from jsonb_array_elements(p_lines) l
    where coalesce(l->>'size', '') !~ '^[0-9]{2}$' or coalesce(l->>'qty', '') !~ '^[1-9][0-9]{0,3}$') then
    raise exception 'راجع المقاسات والكميات';
  end if;
  if p_code is not null then
    select * into p from public.products where tenant_id = t and code = p_code;
    if not found then raise exception 'مفيش صنف بالكود ده'; end if;
    if cost is null then
      select x.cost into cost from public.receipts x where x.product_id = p.id and x.voided_at is null order by x.created_at desc limit 1;
    end if;
  else
    if coalesce(trim(p_supplier), '') = '' or coalesce(trim(p_model), '') = '' or coalesce(trim(p_color), '') = ''
       or not exists (select 1 from public.categories c where c.tenant_id = t and c.name = p_category)
       or coalesce(p_cost, 0) <= 0 or coalesce(p_price, 0) <= 0 then
      raise exception 'كمّل البيانات';
    end if;
    select * into p from public.products
      where tenant_id = t and model = trim(p_model) and color = trim(p_color) and category = p_category limit 1;
    if not found then
      insert into public.products (id, tenant_id, model, color, category, price, code)
      values (gen_random_uuid(), t, trim(p_model), trim(p_color), p_category, p_price, 0) returning * into p;
    elsif who = 'owner' then
      update public.products set price = p_price where id = p.id;
      p.price := p_price;
    end if;
  end if;
  insert into public.receipts (id, tenant_id, product_id, supplier, cost)
  values (r, t, p.id, left(trim(coalesce(p_supplier, '')), 100), coalesce(cost, 0));
  insert into public.receipt_lines (tenant_id, receipt_id, size, qty)
    select t, r, l->>'size', sum((l->>'qty')::integer) from jsonb_array_elements(p_lines) l group by 3;
  return jsonb_build_object('code', p.code, 'name', p.model || ' - ' || p.color, 'price', p.price);
end $$;

do $$ declare d text; begin
  d := pg_get_functiondef('public.record_return(text,uuid,text,integer,text,boolean)'::regprocedure);
  if position($q$array['owner','cashier']$q$ in d) = 0 then raise exception 'record_return changed'; end if;
  execute replace(d, $q$array['owner','cashier']$q$, $q$array['owner']$q$);
end $$;
