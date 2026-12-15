-- Acceptance uses saved online availability. GPS still determines nearby dispatch, navigation and arrival verification.
CREATE OR REPLACE FUNCTION public.srx_action(p_id uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare r public.swiftride_orders;o public.srx_offers;driver boolean;fresh boolean;begin

 driver:=coalesce(public.swift_worker_kind()='driver',false);

 if driver then perform 1 from public.profiles where id=auth.uid() for update;end if;

 select * into r from public.swiftride_orders where id=p_id for update;if not found then raise exception 'Ride not found';end if;

 if p_action='decline' then

  if not driver then raise exception 'Driver access required';end if;update public.srx_offers set state='declined' where ride_id=p_id and driver_id=auth.uid() and state='offered';return;

 end if;

 if p_action='accept' then

  select * into o from public.srx_offers where ride_id=p_id and driver_id=auth.uid() and state='offered' and expires_at>now() for update;

  if not driver or not found or r.status<>'requested' then raise exception 'Offer is no longer available';end if;

  if not coalesce((select online from public.swiftride_driver_online_preferences where driver_id=auth.uid()),false) then raise exception 'Go online before accepting a ride';end if;
 if not exists(select 1 from public.swift_worker_profiles where user_id=auth.uid() and verification_status='verified') then raise exception 'Verified vehicle required';end if;

  if exists(select 1 from public.swiftride_orders where driver_id=auth.uid() and status in ('fare_approval','accepted','en_route','arrived','in_progress')) then raise exception 'Finish your current ride';end if;

  update public.srx_offers set state=case when driver_id=auth.uid() then 'accepted' else 'expired' end where ride_id=p_id and state='offered';

  if o.total_fare>r.total_fare then update public.swiftride_orders set driver_id=auth.uid(),status='fare_approval',fare_approval_expires=now()+interval '90 seconds',updated_at=now() where id=p_id;

  else update public.swiftride_orders set driver_id=auth.uid(),status='accepted',accepted_at=now(),pickup_supplement=o.total_fare-r.base_fare,total_fare=o.total_fare,updated_at=now() where id=p_id;end if;return;

 end if;

 if r.driver_id is distinct from auth.uid() or not driver then raise exception 'Assigned driver access required';end if;

 if p_action='completed' and r.status='completed' then return;end if;

 if (p_action='en_route' and r.status='accepted') or (p_action='in_progress' and r.status='arrived') or (p_action='completed' and r.status='in_progress') then

  update public.swiftride_orders set status=p_action,completed_at=case when p_action='completed' then now() else completed_at end,updated_at=now() where id=p_id;return;

 elsif p_action='arrived' and r.status in ('accepted','en_route') then

  select coalesce(d.online and d.updated_at>now()-interval '90 seconds' and d.accuracy<=100 and public.srx_geo_miles(d.lat,d.lng,r.pickup_lat,r.pickup_lng)<=0.0621371,false) into fresh from public.swiftride_drivers d where driver_id=auth.uid();

  if not coalesce(fresh,false) then raise exception 'Arrival requires fresh GPS within 0.06 mi of pickup';end if;

  update public.swiftride_orders set status='arrived',arrived_at=now(),arrival_verified=true,updated_at=now() where id=p_id;return;

 end if;raise exception 'Invalid ride transition';end $function$
;
CREATE OR REPLACE FUNCTION public.srx_legacy_action(p_id uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$

declare ride public.swiftride_orders; staff text:=public.swiftride_staff();

begin

 if staff is null then raise exception 'Staff access required'; end if;

 -- Serialize claims by driver as well as by ride; unique index is a second guard.

 perform 1 from public.profiles where id=auth.uid() for update;

 select * into ride from public.swiftride_orders where id=p_id for update;

 if not found then raise exception 'Ride not found'; end if;

 if p_action='accept' then

  if staff<>'runner' or ride.status<>'requested' then raise exception 'This ride is no longer available'; end if;

  if not coalesce((select online from public.swiftride_driver_online_preferences where driver_id=auth.uid()),false) then raise exception 'Go online before accepting a ride';end if;

  if exists(select 1 from public.swiftride_orders where driver_id=auth.uid() and status in ('accepted','arrived','in_progress')) then raise exception 'Complete your current ride first'; end if;

  update public.swiftride_orders set driver_id=auth.uid(),status='accepted',updated_at=now() where id=p_id;

 elsif p_action='cancel' and staff='admin' and ride.status in ('requested','accepted','arrived') then

  update public.swiftride_orders set status='cancelled',updated_at=now() where id=p_id;

 elsif ride.driver_id=auth.uid() and ((p_action='arrived' and ride.status='accepted') or (p_action='in_progress' and ride.status='arrived') or (p_action='completed' and ride.status='in_progress')) then

  update public.swiftride_orders set status=p_action,updated_at=now() where id=p_id;

 else raise exception 'That ride action is not allowed'; end if;

end $function$
;
CREATE OR REPLACE FUNCTION public.swiftride_action_duty_base(p_id uuid, p_action text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare r public.swiftride_orders;current_ride public.swiftride_orders;l public.swiftride_pricing_ledger;q swift_ride_private.waiting;e uuid;begin
 if p_action='accept' and public.swift_worker_kind()='driver' then
  perform 1 from public.profiles where id=auth.uid() for update;
  select * into r from public.swiftride_orders where id=p_id for update;
  select * into q from swift_ride_private.waiting where ride_id=p_id;
  if q.driver_id=auth.uid() and q.state='waiting' then return;end if;
  select * into current_ride from public.swiftride_orders where driver_id=auth.uid() and status='in_progress' for update;
  if current_ride.id is not null then
   select * into l from public.swiftride_pricing_ledger where ride_id=p_id;
   if r.status<>'requested' or l.driver_id is distinct from auth.uid() then raise exception 'This is not your quoted ride' using errcode='42501';end if;
   if public.srx_geo_miles(current_ride.dropoff_lat,current_ride.dropoff_lng,r.pickup_lat,r.pickup_lng)>1.864114 or not exists(select 1 from public.swiftride_driver_online_preferences p join public.swift_worker_profiles w on w.user_id=p.driver_id where p.driver_id=auth.uid() and p.online and w.verification_status='verified') then raise exception 'Only a nearby next pickup with an online verified driver can be queued';end if;
   if exists(select 1 from swift_ride_private.waiting where driver_id=auth.uid() and state='waiting') then raise exception 'You already accepted your next ride';end if;
   insert into swift_ride_private.waiting(ride_id,driver_id,blocking_ride_id) values(p_id,auth.uid(),current_ride.id);
   insert into public.delivery_notification_events(ride_id,phase) values(p_id,'accepted') returning id into e;
   insert into public.delivery_push_jobs(event_id,install_id) select e,install_id from public.ride_push_subscriptions where ride_id=p_id;
   return;
  end if;
 end if;
 perform public.swiftride_action_before_waiting(p_id,p_action);
end $function$
;
