begin;
-- Read-only projection. No order updates, payment changes or push events.
create or replace function public.swift_runner_offer_totals(p_order_ids text[])
returns table(order_id text, store_subtotal numeric)
language sql stable security definer set search_path='' as $$
 select o.order_id,
 case
  when jsonb_typeof(t.snapshot->'items')='array' and jsonb_array_length(t.snapshot->'items')>0 then
   (select case when bool_and(coalesce(jsonb_typeof(i->'price')='number' and jsonb_typeof(i->'quantity')='number'
      and (i->>'price')::numeric>=0 and (i->>'quantity')::numeric>0,false))
    then round(sum((i->>'price')::numeric*(i->>'quantity')::numeric),2) else null end
    from jsonb_array_elements(t.snapshot->'items') i)
  when o.customer_tracking_id is null and o.customer_total is not null and o.runner_pay is not null
    and o.customer_total>=o.runner_pay then round(o.customer_total-o.runner_pay,2)
  else null end
 from public.orders o left join public.customer_order_tracking t on t.id=o.customer_tracking_id
 where auth.uid() is not null and cardinality(p_order_ids)<=100 and o.order_id=any(p_order_ids)
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and
   (p.role='admin' or (p.role='runner' and
     (o.assigned_runner_id=p.id or (o.assigned_runner_id is null and o.status in ('Ready','Pending') and public.swift_worker_zone(p.id,o.zone_id))))));
$$;
revoke all on function public.swift_runner_offer_totals(text[]) from public,anon;
grant execute on function public.swift_runner_offer_totals(text[]) to authenticated;
comment on function public.swift_runner_offer_totals(text[]) is 'Runner-visible store item totals, excluding delivery and tips; unknown amounts stay null. Scope is active admin or assigned/available in-zone runner.';
notify pgrst,'reload schema';
commit;
