create schema if not exists swift_runner_shift_private;
revoke all on schema swift_runner_shift_private from public,anon,authenticated;
create table if not exists swift_runner_shift_private.shifts(
 runner_id uuid not null references public.profiles(id) on delete cascade,
 shift_day date not null, started_at timestamptz not null, ends_at timestamptz not null,
 primary key(runner_id,shift_day),check(ends_at>started_at),check(ends_at<=started_at+interval '6 hours'));
alter table swift_runner_shift_private.shifts enable row level security;
revoke all on swift_runner_shift_private.shifts from public,anon,authenticated;
create or replace function swift_runner_shift_private.status(u uuid,at_time timestamptz default now())
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('server_now',at_time,'day',(at_time at time zone 'America/Belize')::date,'started',s.runner_id is not null,'started_at',s.started_at,'ends_at',s.ends_at,'expired',coalesce(at_time>=s.ends_at,false),'remaining_seconds',case when s.runner_id is null then 21600 else greatest(0,floor(extract(epoch from s.ends_at-at_time)))::int end,'resets_at',(((at_time at time zone 'America/Belize')::date+1)::timestamp at time zone 'America/Belize'))
 from (select 1) x left join swift_runner_shift_private.shifts s on s.runner_id=u and s.shift_day=(at_time at time zone 'America/Belize')::date;
$$;
revoke all on function swift_runner_shift_private.status(uuid,timestamptz) from public,anon,authenticated;

create or replace function public.swift_runner_shift_status()
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required';end if;
 r:=swift_runner_shift_private.status(auth.uid());
 if (r->>'expired')::boolean then
  update public.profiles set dispatch_active=false where id=auth.uid() and dispatch_active is distinct from false;
 end if;
 return r||jsonb_build_object('online',(select dispatch_active from public.profiles where id=auth.uid()),'active_runs',(select count(*) from public.orders where assigned_runner_id=auth.uid() and status in('Claimed','On the Way')));
end $$;
revoke all on function public.swift_runner_shift_status() from public,anon;
grant execute on function public.swift_runner_shift_status() to authenticated;

create or replace function public.set_runner_dispatch_active(p_dispatch_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();t timestamptz:=now();d date:=(now() at time zone 'America/Belize')::date;r jsonb;
begin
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
end $$;

create or replace function public.claim_run(p_order_id text)
returns public.orders language plpgsql security definer set search_path='' as $$
declare z text;r jsonb;
begin
 if coalesce(public.swift_worker_kind(),'') not in('runner','admin') then raise exception 'Approved runner access required';end if;
 perform pg_advisory_xact_lock(hashtextextended('runner-shift:'||auth.uid()::text,0));
 r:=swift_runner_shift_private.status(auth.uid());
 if not (r->>'started')::boolean or (r->>'expired')::boolean then raise exception 'Your six-hour shift is unavailable or has ended. Go online during your allowed shift.';end if;
 select zone_id into z from public.orders where order_id=p_order_id;
 if not public.swift_region_admin() and not public.swift_worker_zone(auth.uid(),z) then raise exception 'This run belongs to a different service zone';end if;
 return public.swift_legacy_claim_run(p_order_id);
end $$;
create or replace function swift_runner_shift_private.guard_assignment()
returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if new.assigned_runner_id is not null and (tg_op='INSERT' or new.assigned_runner_id is distinct from old.assigned_runner_id) then
  r:=swift_runner_shift_private.status(new.assigned_runner_id);
  if not (r->>'started')::boolean or (r->>'expired')::boolean then raise exception 'Runner is outside the six-hour shift';end if;
 end if;return new;
end $$;
revoke all on function swift_runner_shift_private.guard_assignment() from public,anon,authenticated;
create trigger zzzzzz_runner_shift_assignment before insert or update of assigned_runner_id on public.orders for each row execute function swift_runner_shift_private.guard_assignment();

create or replace function swift_runner_shift_private.guard_online()
returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if new.role='runner' and new.dispatch_active is true and (tg_op='INSERT' or old.dispatch_active is distinct from true) then
  r:=swift_runner_shift_private.status(new.id);
  if not (r->>'started')::boolean or (r->>'expired')::boolean then raise exception 'Start an eligible six-hour shift before going online';end if;
 end if;return new;
end $$;
revoke all on function swift_runner_shift_private.guard_online() from public,anon,authenticated;
create trigger runner_shift_online before update of dispatch_active on public.profiles for each row execute function swift_runner_shift_private.guard_online();

create or replace function swift_runner_shift_private.expire()
returns void language sql security definer set search_path='' as $$
 update public.profiles p set dispatch_active=false,updated_at=now() where p.role='runner' and p.dispatch_active is true and not exists(select 1 from swift_runner_shift_private.shifts s where s.runner_id=p.id and s.shift_day=(now() at time zone 'America/Belize')::date and s.ends_at>now());
$$;
revoke all on function swift_runner_shift_private.expire() from public,anon,authenticated;
-- Existing online accounts begin the new policy at deployment; historical online time was never recorded.
insert into swift_runner_shift_private.shifts(runner_id,shift_day,started_at,ends_at)
 select id,(now() at time zone 'America/Belize')::date,now(),least(now()+interval '6 hours',((now() at time zone 'America/Belize')::date+1)::timestamp at time zone 'America/Belize') from public.profiles where role='runner' and active and dispatch_active is true on conflict do nothing;
select cron.schedule('swift-runner-shift-expiry','* * * * *','select swift_runner_shift_private.expire()');

create or replace function public.swift_runner_day()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();d date:=(now() at time zone 'America/Belize')::date;result jsonb;fees jsonb;
begin
 if u is null or coalesce(public.swift_worker_kind(),'')<>'runner' then raise exception 'Approved runner access required';end if;
 fees:=public.swift_runner_earnings_report()->0;
 with completed as(select o.*,coalesce(p.worker_amount,o.runner_pay,0) worker_amount,coalesce(p.payment_method,o.payment_method,'Unknown') method,coalesce(p.customer_paid,o.is_paid,false) confirmed,coalesce((select sum(e.amount) from public.swift_worker_payment_events e where e.payment_id=p.id and e.event_kind='payout'),0) paid from public.orders o left join public.swift_worker_payments p on p.worker_kind='runner' and p.source_id=o.order_id where o.assigned_runner_id=u and o.status='Delivered'),
 today as(select * from completed where (runner_completed_at at time zone 'America/Belize')::date=d)
 select jsonb_build_object('day',d,'today_earned',coalesce((select sum(runner_pay) from today),0),'today_runs',(select count(*) from today),'today_cash_earnings',coalesce((select sum(greatest(0,runner_pay-swift_tip_cents/100.0)) from today where method='Cash'),0),'today_online_earnings',coalesce((select sum(runner_pay) from today where method in('Online','SwiftPay')),0),
 'payout_due',coalesce((select sum(case when method='Cash' then greatest(0,swift_tip_cents/100.0-paid) when method in('Online','SwiftPay') and confirmed then greatest(0,worker_amount-paid) else 0 end) from completed),0),'pending_payment',coalesce((select sum(worker_amount) from completed where method in('Online','SwiftPay') and not confirmed),0),'fee_owed',coalesce((fees->>'fee_owed')::numeric,0),'fee_total',coalesce((fees->>'fee_total')::numeric,0),'fee_paid',coalesce((fees->>'fee_paid')::numeric,0),
 'runs',coalesce((select jsonb_agg(jsonb_build_object('id',order_id,'customer',customer_name,'completed_at',runner_completed_at,'pay',runner_pay,'payment_method',method,'pickup',coalesce(nullif(store_name,''),'Pickup'),'kind',run_kind,'tips',swift_tip_cents/100.0) order by runner_completed_at desc) from today),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.swift_runner_day() from public,anon;
grant execute on function public.swift_runner_day() to authenticated;
