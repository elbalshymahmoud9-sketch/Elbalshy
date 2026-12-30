create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id),
  role text not null check (role in ('owner','department','cashier','support')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key,
  tenant_id uuid not null references public.tenants(id),
  model text not null,
  color text not null,
  category text not null,
  price integer not null check (price >= 0),
  code integer not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, code)
);

create table public.receipts (
  id uuid primary key,
  tenant_id uuid not null,
  product_id uuid not null,
  supplier text not null,
  cost integer not null check (cost >= 0),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  unique (tenant_id, id),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id)
);

create table public.receipt_lines (
  tenant_id uuid not null,
  receipt_id uuid not null,
  size text not null,
  qty integer not null check (qty > 0),
  primary key (receipt_id, size),
  foreign key (tenant_id, receipt_id) references public.receipts (tenant_id, id)
);

create table public.supplier_entries (
  id uuid primary key,
  tenant_id uuid not null references public.tenants(id),
  supplier text not null,
  kind text not null check (kind in ('payment','old','visit')),
  amount integer not null check (amount >= 0),
  note text not null default '',
  from_drawer boolean not null default false,
  created_at timestamptz not null default now(),
  voided_at timestamptz
);

create table public.sales (
  id uuid primary key,
  tenant_id uuid not null references public.tenants(id),
  total integer not null check (total >= 0),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  unique (tenant_id, id)
);

create table public.sale_lines (
  tenant_id uuid not null,
  sale_id uuid not null,
  product_id uuid not null,
  size text not null,
  qty integer not null check (qty > 0),
  price integer not null check (price >= 0),
  primary key (sale_id, product_id, size),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id)
);

-- five-digit product code, per store
create schema if not exists private;
create function private.set_product_code() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text, 0));
  select coalesce(max(code), 10000) + 1 into new.code from public.products where tenant_id = new.tenant_id;
  return new;
end $$;
create trigger products_code before insert on public.products for each row execute function private.set_product_code();

create function private.has_role(t uuid, roles text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = (select auth.uid()) and tenant_id = t and role = any(roles))
$$;
grant usage on schema private to authenticated;
grant execute on function private.has_role(uuid, text[]) to authenticated;

alter table public.tenants enable row level security;
alter table public.members enable row level security;
alter table public.products enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_lines enable row level security;
alter table public.supplier_entries enable row level security;
alter table public.sales enable row level security;
alter table public.sale_lines enable row level security;

revoke all on public.tenants, public.members, public.products, public.receipts, public.receipt_lines,
  public.supplier_entries, public.sales, public.sale_lines from anon, authenticated;
grant select on public.tenants, public.members to authenticated;
grant select, insert on public.products, public.receipts, public.receipt_lines,
  public.supplier_entries, public.sales, public.sale_lines to authenticated;
grant update (price) on public.products to authenticated;
grant update (voided_at) on public.receipts, public.supplier_entries, public.sales to authenticated;

create policy read_own on public.members for select to authenticated using (user_id = (select auth.uid()));
create policy read_own on public.tenants for select to authenticated
  using (private.has_role(id, array['owner','department','cashier','support']));

create policy read on public.products for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy read on public.receipts for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy read on public.receipt_lines for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy read on public.sales for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy read on public.sale_lines for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy read on public.supplier_entries for select to authenticated using (private.has_role(tenant_id, array['owner','department']));

create policy add on public.products for insert to authenticated with check (private.has_role(tenant_id, array['owner']));
create policy add on public.receipts for insert to authenticated with check (private.has_role(tenant_id, array['owner']));
create policy add on public.receipt_lines for insert to authenticated with check (private.has_role(tenant_id, array['owner']));
create policy add on public.supplier_entries for insert to authenticated with check (private.has_role(tenant_id, array['owner']));
create policy add on public.sales for insert to authenticated with check (private.has_role(tenant_id, array['owner','cashier']));
create policy add on public.sale_lines for insert to authenticated with check (private.has_role(tenant_id, array['owner','cashier']));

create policy change on public.products for update to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));
create policy change on public.receipts for update to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));
create policy change on public.supplier_entries for update to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));
create policy change on public.sales for update to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));

create index on public.members (tenant_id);
create index on public.receipts (tenant_id, product_id);
create index on public.receipt_lines (tenant_id, receipt_id);
create index on public.supplier_entries (tenant_id);
create index on public.sale_lines (tenant_id, sale_id);
create index on public.sale_lines (tenant_id, product_id);

insert into public.tenants (name) values ('Elbalshy');
