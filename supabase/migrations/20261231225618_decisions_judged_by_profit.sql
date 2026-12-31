alter table public.decisions add column profit_before integer, add column profit_after integer;

-- A discount now succeeds only if gross profit in the 14 days after it beats the 14 days before it.
create or replace function public.evaluate_decisions() returns integer language plpgsql security definer set search_path = '' as $$
declare t uuid; d public.decisions; span constant interval := interval '14 days';
  unit_cost integer; sold integer; before_profit integer; after_profit integer; ok boolean; n integer := 0;
begin
  select tenant_id into t from public.members where user_id = auth.uid() and role = 'owner';
  if t is null then raise exception 'not allowed' using errcode = '42501'; end if;
  for d in select * from public.decisions
    where tenant_id = t and status in ('executed','approved') and evaluated_at is null
      and product_id is not null and baseline is not null and decided_at < now() - span
    for update
  loop
    select r.cost into unit_cost from public.receipts r
      where r.tenant_id = t and r.product_id = d.product_id and r.voided_at is null and r.cost > 0
      order by r.created_at desc limit 1;
    select coalesce(sum(q.qty) filter (where q.created_at >= d.decided_at), 0),
           coalesce(sum(q.qty * (q.price - unit_cost)) filter (where q.created_at < d.decided_at), 0),
           coalesce(sum(q.qty * (q.price - unit_cost)) filter (where q.created_at >= d.decided_at), 0)
      into sold, before_profit, after_profit
      from (select s.created_at, l.price, l.qty - coalesce((select sum(r.qty) from public.returns r
              where r.sale_id = l.sale_id and r.product_id = l.product_id and r.size = l.size), 0) as qty
            from public.sale_lines l join public.sales s on s.id = l.sale_id and s.voided_at is null
            where l.tenant_id = t and l.product_id = d.product_id
              and s.created_at >= d.decided_at - span and s.created_at < d.decided_at + span) q;
    if d.kind = 'discount' then
      ok := case when unit_cost is null then null else after_profit > before_profit end;
    elsif exists (select 1 from public.receipts r where r.tenant_id = t and r.product_id = d.product_id
        and r.voided_at is null and r.created_at >= d.decided_at and r.created_at < d.decided_at + span) then
      ok := sold >= greatest(coalesce((d.baseline->>'in_stock')::integer, 0), 1);
    else
      ok := null; -- the order was never received, so there is nothing to learn from
    end if;
    update public.decisions set sold_after = sold, success = ok, evaluated_at = now(),
      profit_before = case when unit_cost is not null then before_profit end,
      profit_after = case when unit_cost is not null then after_profit end
      where id = d.id;
    n := n + 1;
  end loop;
  return n;
end $$;
