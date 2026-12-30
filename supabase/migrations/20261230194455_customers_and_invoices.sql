create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  code integer not null,
  name text not null default '',
  phone text not null,
  visits integer not null default 0,
  last_visit timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, phone),
  unique (tenant_id, code)
);
alter table public.customers enable row level security;
revoke all on public.customers from anon, authenticated;
grant select on public.customers to authenticated;
create policy read on public.customers for select to authenticated using (private.has_role(tenant_id, array['owner','support']));

alter table public.sales add column invoice_no text, add column customer_id uuid,
  add foreign key (tenant_id, customer_id) references public.customers (tenant_id, id);
create index on public.sales (tenant_id, customer_id);

-- The cashier can attach a customer to a sale without being able to read the customer list.
create function public.record_sale_customer(p_sale uuid, p_name text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sales; c uuid;
begin
  select * into s from public.sales where id = p_sale for update;
  if not found or not private.has_role(s.tenant_id, array['owner','cashier']) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if s.customer_id is not null or coalesce(trim(p_phone), '') = '' then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(s.tenant_id::text, 1));
  insert into public.customers (tenant_id, code, name, phone, visits, last_visit)
  values (s.tenant_id,
    (select coalesce(max(code), 10000) + 1 from public.customers where tenant_id = s.tenant_id),
    left(trim(coalesce(p_name, '')), 100), left(trim(p_phone), 20), 1, s.created_at)
  on conflict (tenant_id, phone) do update set
    visits = public.customers.visits + 1,
    last_visit = greatest(public.customers.last_visit, excluded.last_visit),
    name = case when excluded.name = '' then public.customers.name else excluded.name end
  returning id into c;
  update public.sales set customer_id = c where id = p_sale;
end $$;
revoke execute on function public.record_sale_customer(uuid, text, text) from public, anon;
grant execute on function public.record_sale_customer(uuid, text, text) to authenticated;
