alter table public.decisions
  add column kind text check (kind in ('discount','restock')),
  add column baseline jsonb,
  add column sold_after integer,
  add column success boolean,
  add column evaluated_at timestamptz;
update public.decisions set kind = case when new_price is null then 'restock' else 'discount' end;
grant insert (kind, baseline) on public.decisions to authenticated;

-- Fourteen days after a decision was carried out, record what happened.
create function public.evaluate_decisions() returns integer language plpgsql security definer set search_path = '' as $$
declare t uuid; d public.decisions; until timestamptz; sold integer; ok boolean; n integer := 0;
begin
  select tenant_id into t from public.members where user_id = auth.uid() and role = 'owner';
  if t is null then raise exception 'not allowed' using errcode = '42501'; end if;
  for d in select * from public.decisions
    where tenant_id = t and status in ('executed','approved') and evaluated_at is null
      and product_id is not null and baseline is not null and decided_at < now() - interval '14 days'
    for update
  loop
    until := d.decided_at + interval '14 days';
    select coalesce(sum(l.qty - coalesce((select sum(r.qty) from public.returns r
        where r.sale_id = l.sale_id and r.product_id = l.product_id and r.size = l.size), 0)), 0)
      into sold from public.sale_lines l join public.sales s on s.id = l.sale_id and s.voided_at is null
      where l.tenant_id = t and l.product_id = d.product_id and s.created_at >= d.decided_at and s.created_at < until;
    if d.kind = 'discount' then
      ok := sold > coalesce((d.baseline->>'sold_14d')::integer, 0);
    elsif exists (select 1 from public.receipts r where r.tenant_id = t and r.product_id = d.product_id
        and r.voided_at is null and r.created_at >= d.decided_at and r.created_at < until) then
      ok := sold >= greatest(coalesce((d.baseline->>'in_stock')::integer, 0), 1);
    else
      ok := null; -- the order was never received, so there is nothing to learn from
    end if;
    update public.decisions set sold_after = sold, success = ok, evaluated_at = now() where id = d.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.evaluate_decisions() from public, anon;
grant execute on function public.evaluate_decisions() to authenticated;
