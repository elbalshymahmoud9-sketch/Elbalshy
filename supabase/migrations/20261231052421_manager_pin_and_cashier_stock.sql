create table private.manager_pins (
  tenant_id uuid primary key references public.tenants(id),
  hash text not null,
  tries integer not null default 0,
  locked_until timestamptz
);

create function public.set_manager_pin(p_pin text) returns void language plpgsql security definer set search_path = '' as $$
declare t uuid;
begin
  select tenant_id into t from public.members where user_id = auth.uid() and role = 'owner';
  if t is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{6,12}$' then raise exception 'الكود من ٦ لـ ١٢ رقم'; end if;
  insert into private.manager_pins (tenant_id, hash) values (t, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (tenant_id) do update set hash = excluded.hash, tries = 0, locked_until = null;
end $$;
revoke execute on function public.set_manager_pin(text) from public, anon;
grant execute on function public.set_manager_pin(text) to authenticated;

-- Errors are returned, not raised, so that the failed-attempt counter is not rolled back.
create function public.add_stock_with_pin(p_pin text, p_supplier text, p_category text, p_model text, p_color text,
  p_cost integer, p_price integer, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t uuid; m private.manager_pins; p uuid; r uuid := gen_random_uuid(); c integer;
begin
  select tenant_id into t from public.members where user_id = auth.uid() and role in ('owner','cashier');
  if t is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into m from private.manager_pins where tenant_id = t for update;
  if not found then return jsonb_build_object('error', 'المدير لسه ما عملش كود من الموبايل'); end if;
  if m.locked_until > now() then return jsonb_build_object('error', 'محاولات غلط كتير، استنى ربع ساعة'); end if;
  if extensions.crypt(coalesce(p_pin, ''), m.hash) <> m.hash then
    update private.manager_pins set tries = case when tries >= 4 then 0 else tries + 1 end,
      locked_until = case when tries >= 4 then now() + interval '15 minutes' end where tenant_id = t;
    return jsonb_build_object('error', 'كود المدير غلط');
  end if;
  update private.manager_pins set tries = 0, locked_until = null where tenant_id = t;

  if coalesce(trim(p_supplier), '') = '' or coalesce(trim(p_model), '') = '' or coalesce(trim(p_color), '') = ''
     or coalesce(p_category, '') not in ('رجالي','حريمي','أطفالي') or coalesce(p_cost, 0) <= 0 or coalesce(p_price, 0) <= 0
     or jsonb_typeof(p_lines) is distinct from 'array' then
    return jsonb_build_object('error', 'كمّل البيانات');
  end if;
  if jsonb_array_length(p_lines) = 0 or exists (
    select 1 from jsonb_array_elements(p_lines) l
    where coalesce(l->>'size', '') !~ '^[0-9]{2}$' or coalesce(l->>'qty', '') !~ '^[1-9][0-9]{0,3}$') then
    return jsonb_build_object('error', 'راجع المقاسات والكميات');
  end if;

  select id, code into p, c from public.products
    where tenant_id = t and model = trim(p_model) and color = trim(p_color) and category = p_category limit 1;
  if p is null then
    p := gen_random_uuid();
    insert into public.products (id, tenant_id, model, color, category, price, code)
    values (p, t, trim(p_model), trim(p_color), p_category, p_price, 0) returning code into c;
  else
    update public.products set price = p_price where id = p;
  end if;
  insert into public.receipts (id, tenant_id, product_id, supplier, cost) values (r, t, p, trim(p_supplier), p_cost);
  insert into public.receipt_lines (tenant_id, receipt_id, size, qty)
    select t, r, l->>'size', sum((l->>'qty')::integer) from jsonb_array_elements(p_lines) l group by 3;
  return jsonb_build_object('code', c);
end $$;
revoke execute on function public.add_stock_with_pin(text, text, text, text, text, integer, integer, jsonb) from public, anon;
grant execute on function public.add_stock_with_pin(text, text, text, text, text, integer, integer, jsonb) to authenticated;
