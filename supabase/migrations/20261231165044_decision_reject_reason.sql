alter table public.decisions add column reject_reason text check (reject_reason in ('later','unconvinced','too_big'));

drop function public.decide(uuid, boolean);
create function public.decide(p_id uuid, p_approve boolean, p_reason text default null) returns text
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
  update public.decisions set status = result, decided_at = now(), decided_by = auth.uid(),
    reject_reason = case when p_approve then null else p_reason end where id = p_id;
  return result;
end $$;
revoke execute on function public.decide(uuid, boolean, text) from public, anon;
grant execute on function public.decide(uuid, boolean, text) to authenticated;
