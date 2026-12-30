create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  title text not null,
  reason text not null,
  success_percent integer not null check (success_percent between 0 and 100),
  consequences text not null,
  plan text not null,
  product_id uuid,
  old_price integer,
  new_price integer check (new_price > 0),
  status text not null default 'pending' check (status in ('pending','executed','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  foreign key (tenant_id, product_id) references public.products (tenant_id, id)
);
create index on public.decisions (tenant_id, created_at desc);
alter table public.decisions enable row level security;
revoke all on public.decisions from anon, authenticated;
grant select on public.decisions to authenticated;
grant insert (tenant_id, title, reason, success_percent, consequences, plan, product_id, old_price, new_price) on public.decisions to authenticated;
create policy read on public.decisions for select to authenticated using (private.has_role(tenant_id, array['owner']));
create policy add on public.decisions for insert to authenticated with check (private.has_role(tenant_id, array['owner']));

create function public.decide(p_id uuid, p_approve boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare d public.decisions; result text;
begin
  select * into d from public.decisions where id = p_id for update;
  if not found or not private.has_role(d.tenant_id, array['owner']) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if d.status <> 'pending' then raise exception 'القرار ده اتاخد فيه رأي قبل كده'; end if;
  if not p_approve then
    result := 'rejected';
  elsif d.new_price is not null then
    update public.products set price = d.new_price
      where id = d.product_id and tenant_id = d.tenant_id and price = d.old_price;
    if not found then raise exception 'سعر الصنف اتغير بعد التحليل، اعمل تحليل جديد'; end if;
    result := 'executed';
  else
    result := 'approved';
  end if;
  update public.decisions set status = result, decided_at = now(), decided_by = auth.uid() where id = p_id;
  return result;
end $$;
revoke execute on function public.decide(uuid, boolean) from public, anon;
grant execute on function public.decide(uuid, boolean) to authenticated;

-- Totals only: no customer names or phone numbers leave the database. Runs with the caller's RLS.
create function public.store_summary() returns jsonb language sql stable security invoker set search_path = '' as $$
  with live_sales as (select id, total, created_at from public.sales where voided_at is null),
  sold as (
    select l.product_id, l.size, sum(l.qty) as all_time,
      coalesce(sum(l.qty) filter (where s.created_at > now() - interval '30 days'), 0) as d30
    from public.sale_lines l join live_sales s on s.id = l.sale_id group by 1, 2),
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
revoke execute on function public.store_summary() from public, anon;
grant execute on function public.store_summary() to authenticated;
