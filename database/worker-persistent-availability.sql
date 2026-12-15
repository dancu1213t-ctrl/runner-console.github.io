CREATE OR REPLACE FUNCTION swift_runner_shift_private.status(u uuid, at_time timestamptz DEFAULT now()) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $fn$
select jsonb_build_object('server_now',at_time,'day',(at_time at time zone 'America/Belize')::date,'started',true,'started_at',null,'ends_at',null,'expired',false,'remaining_seconds',null,'resets_at',null,'unlimited',true);
$fn$;
CREATE OR REPLACE FUNCTION swift_runner_shift_private.expire() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$ begin return; end $fn$;
CREATE OR REPLACE FUNCTION swift_driver_duty_private.expire() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$ begin return; end $fn$;
CREATE OR REPLACE FUNCTION swift_weekly_fee_private.pause_sunday() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$ begin return; end $fn$;
CREATE OR REPLACE FUNCTION public.set_runner_dispatch_active(p_dispatch_active boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required';end if;
 if p_dispatch_active is null then raise exception 'Choose online or offline';end if;
 if p_dispatch_active and swift_runner_shift_private.sunday_closed(auth.uid()) then raise exception 'Runners do not work on Sunday. Return Monday.';end if;
 return public.swift_legacy_set_runner_dispatch_active(p_dispatch_active);
end $fn$;
CREATE OR REPLACE FUNCTION public.swift_runner_shift_status() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required';end if;
 return swift_runner_shift_private.status(auth.uid())||jsonb_build_object('closed_today',swift_runner_shift_private.sunday_closed(auth.uid()),'online',(select dispatch_active from public.profiles where id=auth.uid()),'active_runs',(select count(*) from public.orders where assigned_runner_id=auth.uid() and status in('Claimed','On the Way')));
end $fn$;
CREATE OR REPLACE FUNCTION public.swiftride_shift_status() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
declare n integer;closed boolean:=extract(dow from now() at time zone 'America/Belize')=0;
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'')<>'driver' then raise exception 'Approved driver required';end if;
 select (select count(*) from public.swiftride_orders where driver_id=auth.uid() and status in('fare_approval','accepted','en_route','arrived','in_progress'))+(select count(*) from swift_ride_private.waiting where driver_id=auth.uid() and state='waiting') into n;
 return jsonb_build_object('started',true,'expired',false,'unlimited',true,'closed_today',closed,'online',coalesce((select online from public.swiftride_driver_online_preferences where driver_id=auth.uid()),false),'server_now',now(),'ends_at',null,'active_runs',n);
end $fn$;