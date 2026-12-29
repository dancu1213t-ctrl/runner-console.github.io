-- Pickup estimates do not change ride status, fares, or payment state.
create table if not exists swift_ride_private.pickup_progress (
 ride_id uuid primary key references public.swiftride_orders(id) on delete cascade,
 driver_id uuid not null references auth.users(id),
 eta_seconds integer not null check (eta_seconds between 1 and 14400),
 remaining_metres double precision not null check (remaining_metres between 0 and 500000),
 observed_at timestamptz not null,
 updated_at timestamptz not null default now(),
 near_at timestamptz
);
alter table swift_ride_private.pickup_progress enable row level security;
revoke all on swift_ride_private.pickup_progress from public,anon,authenticated;

create or replace function public.swiftride_pickup_status(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.swiftride_orders; p swift_ride_private.pickup_progress; d public.swiftride_drivers; fresh boolean;
begin
 select * into r from public.swiftride_orders where id=p_id;
 if not found or not coalesce((coalesce(auth.jwt()->>'role','')='service_role' or auth.uid()=r.customer_id or auth.uid()=r.driver_id),false) then raise exception 'Ride access required';end if;
 if r.status not in ('accepted','en_route','arrived') then return jsonb_build_object('pickup_eta_seconds',null,'pickup_near',false);end if;
 select * into p from swift_ride_private.pickup_progress where ride_id=r.id and driver_id=r.driver_id;
 select * into d from public.swiftride_drivers where driver_id=r.driver_id;
 fresh:=coalesce(p.updated_at>now()-interval '75 seconds' and p.observed_at>now()-interval '75 seconds' and d.online and d.updated_at>now()-interval '75 seconds' and d.accuracy<=100,false);
 return jsonb_build_object('pickup_eta_seconds',case when fresh and r.status<>'arrived' then p.eta_seconds end,'pickup_eta_updated_at',case when fresh then p.updated_at end,'pickup_near',coalesce(fresh and r.status in ('accepted','en_route') and p.near_at is not null and p.eta_seconds<=180 and p.remaining_metres<=500 and d.accuracy<=50 and public.srx_geo_miles(d.lat,d.lng,r.pickup_lat,r.pickup_lng)<=0.25,false));
end $$;
revoke all on function public.swiftride_pickup_status(uuid) from public,anon;
grant execute on function public.swiftride_pickup_status(uuid) to authenticated,service_role;

create or replace function public.swiftride_pickup_progress(p_id uuid,p_eta_seconds integer,p_remaining_metres double precision,p_lat double precision,p_lng double precision,p_accuracy double precision,p_observed_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.swiftride_orders; p swift_ride_private.pickup_progress; is_near boolean; eid uuid;
begin
 if auth.uid() is null or public.swift_worker_kind() is distinct from 'driver' then raise exception 'Assigned driver access required';end if;
 select * into r from public.swiftride_orders where id=p_id for update;
 if not found or r.driver_id is distinct from auth.uid() or r.status not in ('accepted','en_route') then raise exception 'Pickup is no longer active';end if;
 if p_eta_seconds is null or p_eta_seconds not between 1 and 14400 or p_remaining_metres is null or not(p_remaining_metres between 0 and 500000) or p_accuracy is null or not(p_accuracy between 0 and 100) or p_observed_at is null or p_observed_at<now()-interval '30 seconds' or p_observed_at>now()+interval '5 seconds' then raise exception 'Fresh pickup route and GPS required';end if;
 perform public.swift_driver_location(p_lat,p_lng,p_accuracy,p_observed_at);
 select * into p from swift_ride_private.pickup_progress where ride_id=p_id;
 if p.updated_at>now()-interval '10 seconds' or p.observed_at>p_observed_at then return public.swiftride_pickup_status(p_id);end if;
 is_near:=p_eta_seconds<=180 and p_remaining_metres<=500 and p_accuracy<=50 and public.srx_geo_miles(p_lat,p_lng,r.pickup_lat,r.pickup_lng)<=0.155343;
 insert into swift_ride_private.pickup_progress(ride_id,driver_id,eta_seconds,remaining_metres,observed_at,near_at)
 values(p_id,auth.uid(),p_eta_seconds,p_remaining_metres,p_observed_at,case when is_near then now() end)
 on conflict(ride_id) do update set driver_id=excluded.driver_id,eta_seconds=excluded.eta_seconds,remaining_metres=excluded.remaining_metres,observed_at=excluded.observed_at,updated_at=now(),near_at=case when pickup_progress.driver_id=excluded.driver_id then coalesce(pickup_progress.near_at,excluded.near_at) else excluded.near_at end;
 if is_near and (p.near_at is null or p.driver_id is distinct from auth.uid()) then
  insert into public.delivery_notification_events(ride_id,phase) values(p_id,'pickup_near') returning id into eid;
  insert into public.delivery_push_jobs(event_id,install_id) select eid,install_id from public.ride_push_subscriptions where ride_id=p_id;
 end if;
 return public.swiftride_pickup_status(p_id);
end $$;
revoke all on function public.swiftride_pickup_progress(uuid,integer,double precision,double precision,double precision,double precision,timestamptz) from public,anon;
grant execute on function public.swiftride_pickup_progress(uuid,integer,double precision,double precision,double precision,double precision,timestamptz) to authenticated;

CREATE OR REPLACE FUNCTION public.swiftride_current_priced(p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare r jsonb;q swift_ride_private.waiting;w public.swift_worker_profiles;begin
 r:=public.swiftride_current_before_waiting(p_id);if r is null then return null;end if;
 select * into q from swift_ride_private.waiting where ride_id=(r->>'id')::uuid and state='waiting';
 if found and exists(select 1 from public.swiftride_orders where id=q.blocking_ride_id and status='in_progress') then
  update swift_ride_private.waiting set notice_seen_at=coalesce(notice_seen_at,now()) where ride_id=q.ride_id and notice_seen_at is null;
  select * into w from public.swift_worker_profiles where user_id=q.driver_id;
  return r||jsonb_build_object('status','accepted','driver_tier',(select tier from swift_worker_tier_private.members where user_id=q.driver_id),'driver_busy',true,'driver_id',q.driver_id,'driver_name',(select display_name from public.profiles where id=q.driver_id),'driver_photo',w.photo,'vehicle_photo',(select photo from public.swiftride_vehicle_photos where driver_id=q.driver_id),'license_plate',(select license_plate from public.swiftride_driver_plates where driver_id=q.driver_id),'vehicle_type',w.vehicle_type,'vehicle_model',w.vehicle_model,'vehicle_color',w.vehicle_color,'driver_phone',w.phone,'location_fresh',false,'lat',null,'lng',null,'waiting_cancellation_fee_cents',100);
 end if;return r||jsonb_build_object('driver_tier',(select tier from swift_worker_tier_private.members where user_id=(r->>'driver_id')::uuid),'driver_busy',false,'waiting_cancellation_fee_cents',0)||public.swiftride_pickup_status((r->>'id')::uuid);end $function$

