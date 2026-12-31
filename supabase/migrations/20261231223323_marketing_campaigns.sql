create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  name text not null check (length(trim(name)) between 1 and 100),
  kind text not null check (kind in ('offer','online')),
  category text check (category in ('رجالي','حريمي','أطفالي')),
  percent integer check (percent between 1 and 90),
  spend integer not null default 0 check (spend >= 0),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((kind = 'offer') = (percent is not null))
);
create index on public.campaigns (tenant_id, starts_at desc);
alter table public.campaigns enable row level security;
revoke all on public.campaigns from anon, authenticated;
grant select, insert on public.campaigns to authenticated;
grant update (ends_at, spend) on public.campaigns to authenticated;
create policy read on public.campaigns for select to authenticated using (private.has_role(tenant_id, array['owner','department','cashier']));
create policy add on public.campaigns for insert to authenticated with check (private.has_role(tenant_id, array['owner']));
create policy change on public.campaigns for update to authenticated using (private.has_role(tenant_id, array['owner'])) with check (private.has_role(tenant_id, array['owner']));

-- Net profit during each campaign against a period of the same length just before it.
create function public.campaign_report() returns jsonb language sql stable security invoker set search_path = '' as $$
  with cost as (
    select distinct on (product_id) product_id, cost from public.receipts
    where voided_at is null and cost > 0 order by product_id, created_at desc),
  lines as (
    select s.tenant_id, s.id as sale_id, s.created_at, p.category,
      l.qty - coalesce(b.qty, 0) as qty, l.price, coalesce(c.cost, 0) as cost
    from public.sale_lines l
    join public.sales s on s.id = l.sale_id and s.voided_at is null
    join public.products p on p.id = l.product_id
    left join cost c on c.product_id = l.product_id
    left join (select sale_id, product_id, size, sum(qty) as qty from public.returns group by 1, 2, 3) b
      on b.sale_id = l.sale_id and b.product_id = l.product_id and b.size = l.size),
  windows as (
    select c.*, least(c.ends_at, now()) as until,
      greatest(least(c.ends_at, now()) - c.starts_at, interval '0') as span
    from public.campaigns c where private.has_role(c.tenant_id, array['owner']))
  select coalesce(jsonb_agg(x order by x.starts_at desc), '[]'::jsonb) from (
    select w.id, w.name, w.kind, w.category, w.percent, w.spend / 100.0 as spend_egp, w.starts_at, w.ends_at,
      d.pieces, d.sales / 100.0 as sales_egp, (d.profit - w.spend) / 100.0 as net_egp, d.invoices, d.no_cost,
      b.sales / 100.0 as before_sales_egp, b.profit / 100.0 as before_net_egp
    from windows w
    cross join lateral (
      select coalesce(sum(qty), 0) as pieces, coalesce(sum(qty * price), 0) as sales,
        coalesce(sum(qty * (price - cost)), 0) as profit, count(distinct sale_id) as invoices,
        coalesce(sum(qty) filter (where cost = 0), 0) as no_cost
      from lines l where l.tenant_id = w.tenant_id and l.created_at >= w.starts_at and l.created_at < w.until
        and (w.category is null or l.category = w.category)) d
    cross join lateral (
      select coalesce(sum(qty * price), 0) as sales, coalesce(sum(qty * (price - cost)), 0) as profit
      from lines l where l.tenant_id = w.tenant_id and l.created_at >= w.starts_at - w.span and l.created_at < w.starts_at
        and (w.category is null or l.category = w.category)) b
  ) x
$$;
revoke execute on function public.campaign_report() from public, anon;
grant execute on function public.campaign_report() to authenticated;
