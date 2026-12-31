-- Owner only: row level security applies because the function runs as the caller.
-- p_code set: more pieces of an existing product. An empty supplier means old stock that no supplier is owed for.
create function public.manager_add_stock(p_code integer, p_supplier text, p_category text, p_model text, p_color text,
  p_cost integer, p_price integer, p_lines jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare t uuid; p public.products; r uuid := gen_random_uuid(); cost integer := p_cost;
begin
  select tenant_id into t from public.members where user_id = auth.uid() and role = 'owner';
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
       or coalesce(p_category, '') not in ('رجالي','حريمي','أطفالي') or coalesce(p_cost, 0) <= 0 or coalesce(p_price, 0) <= 0 then
      raise exception 'كمّل البيانات';
    end if;
    select * into p from public.products
      where tenant_id = t and model = trim(p_model) and color = trim(p_color) and category = p_category limit 1;
    if not found then
      insert into public.products (id, tenant_id, model, color, category, price, code)
      values (gen_random_uuid(), t, trim(p_model), trim(p_color), p_category, p_price, 0) returning * into p;
    else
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
revoke execute on function public.manager_add_stock(integer, text, text, text, text, integer, integer, jsonb) from public, anon;
grant execute on function public.manager_add_stock(integer, text, text, text, text, integer, integer, jsonb) to authenticated;

-- The old cashier PIN path is replaced by the manager's own session, so close it.
revoke execute on function public.add_stock_with_pin(text, text, text, text, text, integer, integer, jsonb) from authenticated;
revoke execute on function public.set_manager_pin(text) from authenticated;
