begin;
set local session_replication_role='replica';
do $test$
declare driver uuid; customer uuid; ride uuid:=gen_random_uuid(); info jsonb; count_events int; rejected boolean;
begin
 select p.id into driver from public.profiles p join public.swift_worker_applications a on a.user_id=p.id and a.status='approved' and a.kind='driver' where p.role='runner' and p.active limit 1;
 select id into customer from auth.users where id<>driver limit 1;
 if driver is null or customer is null then raise exception 'Approved driver fixture unavailable';end if;
 insert into public.swiftride_orders(id,customer_id,customer_name,phone,pickup_label,dropoff_label,pickup_lat,pickup_lng,dropoff_lat,dropoff_lng,driver_id,status)
 values(ride,customer,'Pickup QA fixture','0000000','Point A test','Point B test',18.08,-88.56,18.09,-88.56,driver,'accepted');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',driver,'role','authenticated')::text,true);
 info:=public.swiftride_pickup_progress(ride,120,150,18.079,-88.56,10,now());
 if not (info->>'pickup_near')::boolean or (info->>'pickup_eta_seconds')::integer<>120 then raise exception 'Fresh nearby ETA failed';end if;
 perform public.swiftride_pickup_progress(ride,110,140,18.079,-88.56,10,now());
 select count(*) into count_events from public.delivery_notification_events where ride_id=ride and phase='pickup_near';
 if count_events<>1 then raise exception 'Near alert did not deduplicate';end if;
 rejected:=false;begin perform public.swiftride_pickup_progress(ride,0,150,18.079,-88.56,10,now());exception when others then rejected:=true;end;
 if not rejected then raise exception 'Invalid ETA was accepted';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated')::text,true);
 info:=public.swiftride_pickup_status(ride);if (info->>'pickup_eta_seconds')::integer<>120 then raise exception 'Customer ETA read failed';end if;
 rejected:=false;begin perform public.swiftride_pickup_progress(ride,120,150,18.079,-88.56,10,now());exception when others then rejected:=true;end;
 if not rejected then raise exception 'Customer wrote driver ETA';end if;
 update swift_ride_private.pickup_progress set updated_at=now()-interval '2 minutes' where ride_id=ride;
 info:=public.swiftride_pickup_status(ride);if info->>'pickup_eta_seconds' is not null or (info->>'pickup_near')::boolean then raise exception 'Stale ETA leaked';end if;
 perform set_config('request.jwt.claims','{"role":"authenticated"}',true);
 rejected:=false;begin perform public.swiftride_pickup_status(ride);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Unauthenticated read allowed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',customer,'role','authenticated')::text,true);
 update public.swiftride_orders set status='in_progress' where id=ride;
 info:=public.swiftride_pickup_status(ride);if info->>'pickup_eta_seconds' is not null or (info->>'pickup_near')::boolean then raise exception 'Pickup ETA remained during trip';end if;
end $test$;
rollback;
select 'PASS: fresh ETA, near alert deduplication, customer read, driver-only write, invalid/stale rejection, anonymous rejection, trip gating; fixtures rolled back' as result;
