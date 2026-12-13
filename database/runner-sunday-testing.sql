-- One verified, approved runner account may test on Sundays. Other duty checks stay intact.
create or replace function swift_runner_shift_private.sunday_closed(p_worker uuid, p_at timestamptz default now())
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(extract(dow from p_at at time zone 'America/Belize')=0,false)
 and not exists (
  select 1 from auth.users u join public.profiles p on p.id=u.id
  join public.swift_worker_applications a on a.user_id=u.id
  where u.id=p_worker and lower(u.email)='swiftly@swiftshopow.com'
  and u.email_confirmed_at is not null and p.role='runner' and p.active
  and a.kind='runner' and a.status='approved'
 );
$$;
revoke all on function swift_runner_shift_private.sunday_closed(uuid,timestamptz) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.set_runner_dispatch_active(p_dispatch_active boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();t timestamptz:=now();d date:=(now() at time zone 'America/Belize')::date;r jsonb;
begin
 if p_dispatch_active and swift_runner_shift_private.sunday_closed(auth.uid()) then raise exception 'Runners do not work on Sunday. Return Monday.';end if;
 if u is null or coalesce(public.swift_worker_kind(),'') not in('runner','admin') then raise exception 'Approved runner access required';end if;
 perform pg_advisory_xact_lock(hashtextextended('runner-shift:'||u::text,0));
 if p_dispatch_active is null then raise exception 'Choose online or offline';end if;
 if p_dispatch_active then
  if not exists(select 1 from public.runner_profile_photos where runner_id=u and photo is not null) then raise exception 'Take your customer profile photo before going online';end if;
  insert into swift_runner_shift_private.shifts(runner_id,shift_day,started_at,ends_at)
   values(u,d,t,least(t+interval '6 hours',(d+1)::timestamp at time zone 'America/Belize')) on conflict do nothing;
  r:=swift_runner_shift_private.status(u,t);
  if (r->>'expired')::boolean then raise exception 'Your six-hour shift has ended. You can go online after midnight Belize time.';end if;
 end if;
 return public.swift_legacy_set_runner_dispatch_active(p_dispatch_active);
end $function$
;
CREATE OR REPLACE FUNCTION public.claim_run(p_order_id text)
 RETURNS orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare z text;s jsonb;f swift_runner_offer_private.offers;result public.orders;
begin
 if swift_runner_shift_private.sunday_closed(auth.uid()) then raise exception 'No new runs on Sunday';end if;
 if coalesce(public.swift_worker_kind(),'') not in('runner','admin') then raise exception 'Approved runner access required';end if;
 perform pg_advisory_xact_lock(hashtextextended('runner-shift:'||auth.uid()::text,0));
 s:=swift_runner_shift_private.status(auth.uid());
 if not (s->>'started')::boolean or (s->>'expired')::boolean then raise exception 'Your six-hour shift is unavailable or has ended. Go online during your allowed shift.';end if;
 select zone_id into z from public.orders where order_id=p_order_id for update;
 select * into f from swift_runner_offer_private.offers where runner_id=auth.uid() and order_id=p_order_id for update;
 if not found or f.outcome<>'pending' or clock_timestamp()>=f.expires_at then raise exception 'The 45-second offer has expired or is not open. Refresh your available runs.';end if;
 if not public.swift_region_admin() and not public.swift_worker_zone(auth.uid(),z) then raise exception 'This run belongs to a different service zone';end if;
 result:=public.swift_legacy_claim_run(p_order_id);
 update swift_runner_offer_private.offers set outcome='accepted',resolved_at=clock_timestamp() where runner_id=auth.uid() and order_id=p_order_id;
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.swift_runner_shift_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb;
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required';end if;
 r:=swift_runner_shift_private.status(auth.uid());
 if (r->>'expired')::boolean or swift_runner_shift_private.sunday_closed(auth.uid()) then
  update public.profiles set dispatch_active=false where id=auth.uid() and dispatch_active is distinct from false;
 end if;
 return r||jsonb_build_object('closed_today',swift_runner_shift_private.sunday_closed(auth.uid()),'online',(select dispatch_active from public.profiles where id=auth.uid()),'active_runs',(select count(*) from public.orders where assigned_runner_id=auth.uid() and status in('Claimed','On the Way')));
end $function$
;
CREATE OR REPLACE FUNCTION swift_weekly_fee_private.pause_sunday()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin if extract(dow from now() at time zone 'America/Belize')<>0 then return;end if;
 update public.profiles set dispatch_active=false where role='runner' and dispatch_active is distinct from false and swift_runner_shift_private.sunday_closed(id);
 update public.swiftride_driver_online_preferences set online=false where online;
 update public.swiftride_drivers d set online=false where d.online and not exists(select 1 from public.swiftride_orders r where r.driver_id=d.driver_id and r.status in('fare_approval','accepted','en_route','arrived','in_progress'));
end $function$
;
CREATE OR REPLACE FUNCTION swift_runner_offer_private.settle(u uuid, k text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders;r swift_runner_offer_private.offers;inserted integer;oldpay numeric;newpay numeric;shift jsonb;
begin
 select * into o from public.orders where order_id=k for update;
 if not found then return;end if;
 select * into r from swift_runner_offer_private.offers where runner_id=u and order_id=k for update;
 if not found or r.outcome<>'pending' then return;end if;
 if o.assigned_runner_id=u and o.status in('Claimed','On the Way','Delivered') then
  update swift_runner_offer_private.offers set outcome='accepted',resolved_at=clock_timestamp() where runner_id=u and order_id=k;return;
 end if;
 shift:=swift_runner_shift_private.status(u);
 if swift_runner_shift_private.sunday_closed(u) or o.assigned_runner_id is not null or o.status not in('Ready','Pending') or (shift->>'expired')::boolean then
  update swift_runner_offer_private.offers set outcome='withdrawn',resolved_at=clock_timestamp() where runner_id=u and order_id=k;return;
 end if;
 if exists(select 1 from public.runner_run_declines where runner_id=u and order_id=k) then
  update swift_runner_offer_private.offers set outcome='declined',resolved_at=clock_timestamp() where runner_id=u and order_id=k;return;
 end if;
 if clock_timestamp()<r.expires_at then return;end if;
 insert into public.runner_run_declines(order_id,runner_id) values(k,u) on conflict do nothing;
 get diagnostics inserted=row_count;
 if inserted=1 then
  oldpay:=coalesce(o.runner_pay,case when o.priority='Priority' then 4.5 when o.priority='Urgent' then 6 else 3.5 end);
  perform set_config('swiftshop.declining_order',k,true);
  update public.orders set runner_pay=case when priority='Urgent' then 6 else oldpay+.5 end,decline_count=coalesce(decline_count,0)+1,status='Ready',active_status='Unassigned',updated_at=now() where order_id=k returning runner_pay into newpay;
  insert into public.runner_declines(order_reference,runner_id,prior_pay,new_pay) values(k,u,oldpay,newpay) on conflict do nothing;
  insert into public.run_events(order_reference,actor_id,event_type,detail) values(k,u,'declined',jsonb_build_object('reason','offer_timeout','seconds',45,'prior_pay',oldpay,'new_pay',newpay));
 end if;
 update swift_runner_offer_private.offers set outcome='timed_out',resolved_at=clock_timestamp() where runner_id=u and order_id=k;
end $function$
;
notify pgrst, 'reload schema';
