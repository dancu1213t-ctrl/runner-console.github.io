create schema if not exists swift_runner_offer_private;
revoke all on schema swift_runner_offer_private from public,anon,authenticated;
create table if not exists swift_runner_offer_private.offers(
 runner_id uuid not null references public.profiles(id) on delete cascade,
 order_id text not null references public.orders(order_id) on delete cascade,
 presented_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '45 seconds',
 outcome text not null default 'pending' check(outcome in('pending','accepted','timed_out','withdrawn','declined')),
 resolved_at timestamptz,primary key(runner_id,order_id));
alter table swift_runner_offer_private.offers enable row level security;
revoke all on swift_runner_offer_private.offers from public,anon,authenticated;
create unique index if not exists runner_one_pending_offer on swift_runner_offer_private.offers(runner_id) where outcome='pending';
create or replace function swift_runner_offer_private.settle(u uuid,k text)
returns void language plpgsql security definer set search_path='' as $$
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
 if o.assigned_runner_id is not null or o.status not in('Ready','Pending') or (shift->>'expired')::boolean then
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
end $$;
revoke all on function swift_runner_offer_private.settle(uuid,text) from public,anon,authenticated;
create or replace function public.swift_runner_offer(p_order_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();o public.orders;r swift_runner_offer_private.offers;other_id text;at_time timestamptz:=clock_timestamp();shift jsonb;
begin
 if u is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required';end if;
 -- Serialize per runner. A runner cannot start clocks on several offers simultaneously.
 perform pg_advisory_xact_lock(hashtextextended('runner-offer:'||u::text,0));
 select order_id into other_id from swift_runner_offer_private.offers where runner_id=u and outcome='pending' and order_id<>p_order_id;
 if other_id is not null then raise exception 'Finish the current offer first';end if;
 select * into o from public.orders where order_id=p_order_id for update;
 if not found then raise exception 'Run not found';end if;
 perform swift_runner_offer_private.settle(u,p_order_id);
 select * into r from swift_runner_offer_private.offers where runner_id=u and order_id=p_order_id;
 if not found then
  shift:=swift_runner_shift_private.status(u);
  if not (shift->>'started')::boolean or (shift->>'expired')::boolean or not exists(select 1 from public.profiles where id=u and active and dispatch_active is true) then raise exception 'Go online during your eligible shift to receive offers';end if;
  if not public.swift_worker_zone(u,o.zone_id) then raise exception 'This run belongs to another service zone';end if;
  if o.assigned_runner_id is not null or o.status not in('Ready','Pending') then raise exception 'Run is no longer available';end if;
  if exists(select 1 from public.runner_run_declines where runner_id=u and order_id=p_order_id) then raise exception 'You already declined this run';end if;
  if exists(select 1 from swift_runner_offer_private.offers where runner_id=u and outcome='pending') then raise exception 'Finish the current offer first';end if;
  at_time:=clock_timestamp();
  insert into swift_runner_offer_private.offers(runner_id,order_id,presented_at,expires_at) values(u,p_order_id,at_time,at_time+interval '45 seconds') returning * into r;
 end if;
 return jsonb_build_object('order_id',r.order_id,'outcome',r.outcome,'presented_at',r.presented_at,'expires_at',r.expires_at,'server_now',clock_timestamp(),'seconds',45);
end $$;
revoke all on function public.swift_runner_offer(text) from public,anon;
grant execute on function public.swift_runner_offer(text) to authenticated;
create or replace function swift_runner_offer_private.expire()
returns void language plpgsql security definer set search_path='' as $$
declare o record;r record;
begin
 for o in select x.order_id from public.orders x where exists(select 1 from swift_runner_offer_private.offers f where f.order_id=x.order_id and f.outcome='pending' and (f.expires_at<=clock_timestamp() or x.assigned_runner_id is not null or x.status not in('Ready','Pending'))) order by x.order_id limit 100 for update of x skip locked loop
  for r in select runner_id from swift_runner_offer_private.offers where order_id=o.order_id and outcome='pending' order by runner_id loop
   perform swift_runner_offer_private.settle(r.runner_id,o.order_id);
  end loop;
 end loop;
end $$;
revoke all on function swift_runner_offer_private.expire() from public,anon,authenticated;
select cron.schedule('swift-runner-offer-expiry','1 second','select swift_runner_offer_private.expire()');

create or replace function public.claim_run(p_order_id text)
returns public.orders language plpgsql security definer set search_path='' as $$
declare z text;s jsonb;f swift_runner_offer_private.offers;result public.orders;
begin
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
end $$;
