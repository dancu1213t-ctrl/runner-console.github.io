CREATE OR REPLACE FUNCTION public.srx_dispatch_offer(p_ride uuid, p_driver uuid, p_pickup_meters numeric, p_pickup_seconds integer, p_observed_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare r public.swiftride_orders;cfg jsonb;supp numeric;radius numeric;begin
 if extract(dow from now() at time zone 'America/Belize')=0 then return false;end if;
 if not coalesce((select online from public.swiftride_driver_online_preferences where driver_id=p_driver),false) then return false;end if;



 select * into r from public.swiftride_orders where id=p_ride for update;if not found or r.status<>'requested' or r.quote_id is null or p_driver=r.customer_id then return false;end if;



 if not public.swift_worker_zone(p_driver,r.zone_id) then return false;end if;
 if p_pickup_meters is null or p_pickup_meters<0 or p_pickup_seconds is null or p_pickup_seconds<0 or p_observed_at is null or p_observed_at<now()-interval '90 seconds' then return false;end if;



 select least(max_radius_miles,power(2,floor(extract(epoch from(now()-r.created_at))/search_step_seconds))) into radius from public.srx_settings;



 if p_pickup_meters/1609.344>radius then return false;end if;



 if not exists(select 1 from public.swiftride_drivers d join public.profiles p on p.id=d.driver_id join public.swift_worker_applications a on a.user_id=p.id join public.swift_worker_profiles w on w.user_id=p.id where p.id=p_driver and p.active and d.online and d.updated_at>now()-interval '90 seconds' and w.verification_status='verified' and a.kind='driver' and a.status='approved') or exists(select 1 from public.swiftride_orders where driver_id=p_driver and status in ('fare_approval','accepted','en_route','arrived','in_progress')) then return false;end if;



 select settings into cfg from public.srx_quotes where id=r.quote_id;supp:=greatest(0,p_pickup_meters/1609.344-(cfg->>'pickup_included_miles')::numeric)*(cfg->>'pickup_per_mile')::numeric;



 insert into public.srx_offers(ride_id,driver_id,pickup_miles,pickup_seconds,pickup_supplement,total_fare) values(r.id,p_driver,p_pickup_meters/1609.344,p_pickup_seconds,supp,public.srx_fare(0,r.base_fare+supp,0,0)) on conflict do nothing;return found;end $function$

;
