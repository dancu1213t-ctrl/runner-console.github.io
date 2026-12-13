create or replace function public.swift_runner_home()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); a bigint; d bigint; v text;
begin
 if u is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required'; end if;
 select count(*) into a from public.orders where assigned_runner_id=u;
 select count(*) into d from public.runner_run_declines where runner_id=u;
 select coalesce(nullif(trim(vehicle_model),''),(select nullif(trim(vehicle),'') from public.swift_worker_applications where user_id=u),'Vehicle not set') into v from public.swift_worker_profiles where user_id=u;
 return jsonb_build_object('name',(select display_name from public.profiles where id=u),'vehicle',coalesce(v,(select nullif(trim(vehicle),'') from public.swift_worker_applications where user_id=u),'Vehicle not set'),'rating',public.swift_rating_summary('runner',u::text),'accepted',a,'declined',d,'acceptance',case when a+d>0 then round(100.0*a/(a+d),0) else null end,'active_runs',(select count(*) from public.orders where assigned_runner_id=u and status in ('Claimed','On the Way')));
end $$;
revoke all on function public.swift_runner_home() from public,anon;
grant execute on function public.swift_runner_home() to authenticated;

create or replace function public.get_customer_tracking(p_id uuid,p_token uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb; runner uuid;
begin
 r:=public.get_customer_tracking_before_motion(p_id,p_token);
 select runner_id into runner from public.customer_order_tracking where id=p_id and access_token=p_token;
 return r||jsonb_build_object('runner_rating',case when runner is not null then public.swift_rating_summary('runner',runner::text) else null end,'delivery_progress',swift_tracking_private.progress(p_id),'runner_location',swift_tracking_private.runner_location(p_id),'courier_quote',(select snapshot->'courier_quote' from public.customer_order_tracking where id=p_id),'courier_tier_review',(select snapshot->'courier_tier_review' from public.customer_order_tracking where id=p_id));
end $$;