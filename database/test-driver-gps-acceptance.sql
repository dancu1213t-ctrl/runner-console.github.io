
-- Transactional regression: all account, GPS, shift and ride fixtures roll back.
alter table public.swiftride_orders disable trigger "new-ride-alert";
alter table public.swiftride_orders disable trigger zz_swift_app_request_guard;
do $test$
declare u uuid;c uuid;q uuid:=gen_random_uuid();k uuid:=gen_random_uuid();s jsonb;
begin
 select a.user_id into u from public.swift_worker_applications a join public.profiles p on p.id=a.user_id where a.kind='driver' and a.status='approved' and p.active limit 1;
 select id into c from auth.users where id<>u limit 1;
 if u is null or c is null then raise exception 'Approved driver fixture missing';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 -- Only inside this rolled-back test, free the fixture driver from older active work.
 update public.swiftride_orders set status='cancelled' where driver_id=u and status in('fare_approval','accepted','en_route','arrived','in_progress');
 update swift_ride_private.waiting set state='cancelled' where driver_id=u and state='waiting';
 update public.swift_worker_profiles set photo=null,verification_status='verified' where user_id=u;
 insert into swift_runner_shift_private.shifts(runner_id,shift_day,started_at,ends_at)
 values(u,(now() at time zone 'America/Belize')::date,now()-interval '8 hours',now()-interval '2 hours')
 on conflict(runner_id,shift_day) do update set started_at=excluded.started_at,ends_at=excluded.ends_at;
 s:=public.swiftride_driver_online(true);
 if not(s->>'online')::boolean then raise exception 'Online blocked without photo or after six hours';end if;
 perform public.swift_driver_location(18.07918,-88.56174,5,now());
 perform swift_driver_duty_private.expire();
 if not (public.swiftride_driver_online()->>'online')::boolean then raise exception 'Duty cron still forced driver offline';end if;
 s:=public.swiftride_shift_status();if (s->>'expired')::boolean then raise exception 'Driver still expires after six hours';end if;
 insert into public.srx_quotes(id,customer_id,pickup_lat,pickup_lng,dropoff_lat,dropoff_lng,pickup_label,dropoff_label,trip_miles,trip_seconds,encoded_route,base_fare,total_fare,settings)
 values(q,c,18.07918,-88.56174,18.08278,-88.56032,'Rollback pickup','Rollback destination',1,300,'test',5,5,'{"pickup_included_miles":1,"pickup_per_mile":1}');
 insert into public.swiftride_orders(id,quote_id,customer_id,customer_name,phone,pickup_label,dropoff_label,pickup_lat,pickup_lng,dropoff_lat,dropoff_lng,base_fare,total_fare,status)
 values(k,q,c,'Rollback test','0000000','Rollback pickup','Rollback destination',18.07918,-88.56174,18.08278,-88.56032,5,5,'requested');
 insert into public.swiftride_pricing_ledger(ride_id,driver_id,customer_id,standard_fare,pickup_supplement,road_miles,pickup_miles)
 values(k,u,c,5,0,1,0);
 if not public.srx_dispatch_offer(k,u,100,30,now()) then raise exception 'Dispatch still requires six-hour shift';end if;
 if exists(select 1 from swift_driver_duty_private.offers where ride_id=k) then raise exception 'Unexpected new timer fixture';end if;
 -- Simulate camera-free driver with GPS denied/stale after the legitimate offer was made.
 update public.swiftride_drivers set online=false,lat=null,lng=null,accuracy=null,updated_at=now()-interval '10 minutes',gps_observed_at=null where driver_id=u;
 perform public.swiftride_action_priced(k,'accept');
 if not exists(select 1 from public.swiftride_orders where id=k and driver_id=u and status='accepted') then raise exception 'Ride did not accept';end if;
 -- Normal arrival/start/finish state guards and quoted-driver checks remain active.
 begin perform public.swiftride_action_priced(k,'in_progress');raise exception 'Invalid transition allowed';
 exception when raise_exception then if SQLERRM='Invalid transition allowed' then raise;end if;end;
 begin perform public.swiftride_action_priced(k,'arrived');raise exception 'Arrival without GPS allowed';
 exception when raise_exception then if SQLERRM='Arrival without GPS allowed' then raise;end if;end;
 perform public.swift_driver_location(18.07918,-88.56174,5,now());
 perform public.swiftride_action_priced(k,'arrived');
 perform public.swiftride_action_priced(k,'in_progress');
 if not exists(select 1 from public.swiftride_orders where id=k and status='in_progress') then raise exception 'Ride progress failed';end if;
 if exists(select 1 from pg_trigger where tgrelid='public.swiftride_orders'::regclass and tgname='driver_shift_offer_guard') then raise exception 'Extra duty trigger remains';end if;
end $test$;
select 'PASS offered ride accepts with denied/stale GPS and no face photo/shift allowance; arrival still requires a fresh nearby GPS fix; normal state transitions retained' result;
