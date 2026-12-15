CREATE OR REPLACE FUNCTION public.swiftride_driver_online(p_online boolean DEFAULT NULL::boolean, p_subscription jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare state jsonb; result jsonb;
begin
 if p_online is true and extract(dow from now() at time zone 'America/Belize')=0 then raise exception 'Drivers do not work on Sunday. Return Monday.';end if;
 state=to_jsonb(public.swift_worker_status());
 if auth.uid() is null or state->>'role' is distinct from 'driver' or state->>'status' is distinct from 'approved' or not coalesce((state->>'active')::boolean,false) then raise exception 'Approved active driver required'; end if;
 if p_subscription is not null and (p_subscription->>'endpoint' is null or p_subscription#>>'{keys,p256dh}' is null or p_subscription#>>'{keys,auth}' is null or p_subscription->>'endpoint' not like 'https://%') then raise exception 'Invalid push subscription'; end if;
 insert into public.swiftride_driver_online_preferences(driver_id) values(auth.uid()) on conflict do nothing;
 update public.swiftride_driver_online_preferences set online=coalesce(p_online,online),push_subscription=coalesce(p_subscription,push_subscription),updated_at=now() where driver_id=auth.uid();
 select jsonb_build_object('online',online,'pushRegistered',push_subscription is not null) into result from public.swiftride_driver_online_preferences where driver_id=auth.uid();
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.swiftride_presence(p_online boolean, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_accuracy double precision DEFAULT NULL::double precision)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if public.swiftride_staff() is distinct from 'runner' then raise exception 'Active driver account required'; end if;
 if p_online and (p_lat is null or p_lng is null or not(p_lat between -90 and 90) or not(p_lng between -180 and 180) or p_accuracy is null or not(p_accuracy between 0 and 200)) then raise exception 'A fresh accurate GPS location is required'; end if;
 insert into public.swiftride_drivers(driver_id,online,lat,lng,accuracy,updated_at) values(auth.uid(),p_online,p_lat,p_lng,p_accuracy,now())
 on conflict(driver_id) do update set online=excluded.online,lat=excluded.lat,lng=excluded.lng,accuracy=excluded.accuracy,updated_at=excluded.updated_at;
end $function$
;
-- Restore the established priced/owned ride action chain; keep Sunday policy and all fare, GPS, vehicle, state and payment checks.
create or replace function public.swiftride_action_priced(p_id uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_action='accept' and extract(dow from now() at time zone 'America/Belize')=0 then raise exception 'No new rides on Sunday';end if;
 perform public.swiftride_action_duty_base(p_id,p_action);
end $$;
drop trigger if exists driver_shift_offer_guard on public.swiftride_orders;
-- Keep the old endpoint compatible with already-open driver sessions, without imposing a six-hour allowance.
create or replace function public.swiftride_shift_status() returns jsonb
language plpgsql security definer set search_path='' as $$
declare n integer;closed boolean:=extract(dow from now() at time zone 'America/Belize')=0;
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'')<>'driver' then raise exception 'Approved driver required';end if;
 select (select count(*) from public.swiftride_orders where driver_id=auth.uid() and status in('fare_approval','accepted','en_route','arrived','in_progress'))+
 (select count(*) from swift_ride_private.waiting where driver_id=auth.uid() and state='waiting') into n;
 if closed then update public.swiftride_driver_online_preferences set online=false,updated_at=now() where driver_id=auth.uid();
 if n=0 then update public.swiftride_drivers set online=false where driver_id=auth.uid();end if;end if;
 return jsonb_build_object('started',true,'expired',false,'closed_today',closed,'online',coalesce((select online from public.swiftride_driver_online_preferences where driver_id=auth.uid()),false),
 'server_now',now(),'ends_at',((now() at time zone 'America/Belize')::date+1)::timestamp at time zone 'America/Belize','active_runs',n);
end $$;
-- Driver cron retains Sunday closure only. Runner expiry and offer timers are untouched.
create or replace function swift_driver_duty_private.expire() returns void
language plpgsql security definer set search_path='' as $$
begin
 if extract(dow from now() at time zone 'America/Belize')=0 then
 update public.swiftride_driver_online_preferences set online=false,updated_at=now() where online;
 update public.swiftride_drivers d set online=false where d.online and not exists(select 1 from public.swiftride_orders r where r.driver_id=d.driver_id and r.status in('fare_approval','accepted','en_route','arrived','in_progress'));
 end if;
end $$;

