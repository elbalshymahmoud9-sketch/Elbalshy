create table public.returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sale_id uuid not null,
  product_id uuid not null,
  size text not null,
  qty integer not null check (qty > 0),
  refund integer not null check (refund >= 0),
  reason text not null,
  defect boolean not null default false,
  customer_id uuid,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id)
);
create index on public.returns (tenant_id, sale_id);
alter table public.returns enable row level security;
revoke all on public.returns from anon, authenticated;
grant select on public.returns to authenticated;
create policy read on public.returns for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier','support']));

create function public.record_return(p_invoice text, p_product uuid, p_size text, p_qty integer, p_reason text, p_defect boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare s public.sales; l public.sale_lines; done integer;
begin
  select * into s from public.sales
    where invoice_no = upper(trim(p_invoice)) and voided_at is null and private.has_role(tenant_id, array['owner','cashier'])
    for update;
  if not found then raise exception 'مفيش فاتورة بالرقم ده'; end if;
  if now() > s.created_at + (case when p_defect then interval '30 days' else interval '14 days' end) then
    raise exception 'مدة الاسترجاع خلصت';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'اكتب سبب الاسترجاع'; end if;
  select * into l from public.sale_lines where sale_id = s.id and product_id = p_product and size = p_size;
  select coalesce(sum(qty), 0) into done from public.returns where sale_id = s.id and product_id = p_product and size = p_size;
  if l.sale_id is null or p_qty is null or p_qty < 1 or done + p_qty > l.qty then raise exception 'الكمية أكبر من اللي اتباع'; end if;
  insert into public.returns (tenant_id, sale_id, product_id, size, qty, refund, reason, defect, customer_id)
  values (s.tenant_id, s.id, p_product, p_size, p_qty, l.price * p_qty, left(trim(p_reason), 300), coalesce(p_defect, false), s.customer_id);
  return l.price * p_qty;
end $$;
revoke execute on function public.record_return(text, uuid, text, integer, text, boolean) from public, anon;
grant execute on function public.record_return(text, uuid, text, integer, text, boolean) to authenticated;

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  name text not null,
  job text not null default '',
  salary integer not null default 0 check (salary >= 0),
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create table public.deductions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  employee_id uuid not null,
  amount integer not null check (amount > 0),
  reason text not null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, employee_id) references public.employees (tenant_id, id) on delete cascade
);
create index on public.deductions (tenant_id, employee_id);
alter table public.employees enable row level security;
alter table public.deductions enable row level security;
revoke all on public.employees, public.deductions from anon, authenticated;
grant select, insert, delete on public.employees, public.deductions to authenticated;
create policy owner_all on public.employees for all to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));
create policy owner_all on public.deductions for all to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));

create or replace function public.store_summary() returns jsonb language sql stable security invoker set search_path = '' as $$
  with live_sales as (select id, total, created_at from public.sales where voided_at is null),
  back as (select r.sale_id, r.product_id, r.size, sum(r.qty) as qty from public.returns r group by 1, 2, 3),
  sold as (
    select l.product_id, l.size, sum(l.qty - coalesce(b.qty, 0)) as all_time,
      coalesce(sum(l.qty - coalesce(b.qty, 0)) filter (where s.created_at > now() - interval '30 days'), 0) as d30
    from public.sale_lines l join live_sales s on s.id = l.sale_id
    left join back b on b.sale_id = l.sale_id and b.product_id = l.product_id and b.size = l.size
    group by 1, 2),
  got as (
    select r.product_id, l.size, sum(l.qty) as qty
    from public.receipt_lines l join public.receipts r on r.id = l.receipt_id and r.voided_at is null group by 1, 2),
  stock as (
    select g.product_id, sum(g.qty - coalesce(s.all_time, 0)) as in_stock, coalesce(sum(s.d30), 0) as sold_30d,
      jsonb_object_agg(g.size, g.qty - coalesce(s.all_time, 0)) as sizes
    from got g left join sold s on s.product_id = g.product_id and s.size = g.size group by 1)
  select jsonb_build_object(
    'today', current_date,
    'sales_egp', (select jsonb_build_object(
       'last_7_days', coalesce(sum(total) filter (where created_at > now() - interval '7 days'), 0) / 100.0,
       'last_30_days', coalesce(sum(total) filter (where created_at > now() - interval '30 days'), 0) / 100.0,
       'previous_30_days', coalesce(sum(total) filter (where created_at <= now() - interval '30 days' and created_at > now() - interval '60 days'), 0) / 100.0,
       'invoices_30_days', count(*) filter (where created_at > now() - interval '30 days')) from live_sales),
    'refunds_30_days_egp', (select coalesce(sum(refund), 0) / 100.0 from public.returns where created_at > now() - interval '30 days'),
    'products', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
       select p.id, p.model, p.color, p.category, p.price / 100.0 as price_egp,
         (select r.cost / 100.0 from public.receipts r where r.product_id = p.id and r.voided_at is null order by r.created_at desc limit 1) as cost_egp,
         k.in_stock, k.sold_30d, k.sizes,
         (current_date - p.created_at::date) as age_days
       from public.products p join stock k on k.product_id = p.id
       order by k.sold_30d desc, k.in_stock desc limit 200) x),
    'customers', (select jsonb_build_object('total', count(*),
       'repeat', count(*) filter (where visits > 1),
       'away_over_60_days', count(*) filter (where last_visit < now() - interval '60 days')) from public.customers))
$$;
