do $$
declare tester uuid; normal uuid; result jsonb; blocked boolean; d date:=(now() at time zone 'America/Belize')::date;
begin
 select id into tester from auth.users where lower(email)='swiftly@swiftshopow.com' and email_confirmed_at is not null;
 select p.id into normal from public.profiles p join public.swift_worker_applications a on a.user_id=p.id join auth.users u on u.id=p.id where p.active and p.role='runner' and a.kind='runner' and a.status='approved' and lower(u.email)<>'swiftly@swiftshopow.com' limit 1;
 if tester is null or normal is null then raise exception 'Missing test account'; end if;
 if swift_runner_shift_private.sunday_closed(tester,'2026-12-13 18:00:00+00') then raise exception 'Tester is blocked on Sunday';end if;
 if not swift_runner_shift_private.sunday_closed(normal,'2026-12-13 18:00:00+00') or not swift_runner_shift_private.sunday_closed(null,'2026-12-13 18:00:00+00') then raise exception 'Other accounts gained Sunday access';end if;
 if swift_runner_shift_private.sunday_closed(normal,'2026-12-14 18:00:00+00') then raise exception 'Monday changed';end if;
 if has_function_privilege('authenticated','swift_runner_shift_private.sunday_closed(uuid,timestamptz)','execute') or has_function_privilege('anon','swift_runner_shift_private.sunday_closed(uuid,timestamptz)','execute') then raise exception 'Helper is exposed';end if;
 if extract(dow from now() at time zone 'America/Belize')<>0 then raise exception 'Run real Sunday flow checks on Sunday';end if;
 perform set_config('request.jwt.claim.sub',normal::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',normal,'email','swiftly@swiftshopow.com','role','authenticated')::text,true);
 result:=public.swift_runner_shift_status();
 if (result->>'closed_today')::boolean is distinct from true then raise exception 'Forged email bypassed Sunday';end if;
 blocked:=false;begin perform public.set_runner_dispatch_active(true);exception when others then if sqlerrm like '%Sunday%' then blocked:=true;else raise;end if;end;
 if not blocked then raise exception 'Normal runner can go online';end if;
 perform set_config('request.jwt.claim.sub',tester::text,true);
 result:=public.swift_runner_shift_status();
 if (result->>'closed_today')::boolean then raise exception 'Tester UI remains closed';end if;
 -- Temporary setup is rolled back; no real photo, shifts or availability changes persist.
 insert into public.runner_profile_photos(runner_id,photo) values(tester,'data:image/jpeg;base64,/9j/2Q==') on conflict(runner_id) do nothing;
 insert into swift_runner_shift_private.shifts(runner_id,shift_day,started_at,ends_at) select worker,d,now(),now()+interval '1 hour' from unnest(array[tester,normal]) worker on conflict(runner_id,shift_day) do update set started_at=excluded.started_at,ends_at=excluded.ends_at;
 if public.set_runner_dispatch_active(true) is distinct from true then raise exception 'Tester cannot go online';end if;
 result:=public.swift_runner_shift_status();
 if not (result->>'online')::boolean or (result->>'closed_today')::boolean then raise exception 'Tester status not online';end if;
 update public.profiles set dispatch_active=true where id=normal;
 perform swift_weekly_fee_private.pause_sunday();
 if not (select dispatch_active from public.profiles where id=tester) then raise exception 'Sunday cron removed tester';end if;
 if (select dispatch_active from public.profiles where id=normal) then raise exception 'Sunday cron failed for normal runner';end if;
 blocked:=false;begin perform public.claim_run('rollback-nonexistent-test-offer');exception when others then if sqlerrm like '%45-second%' then blocked:=true;else raise;end if;end;
 if not blocked then raise exception 'Claim bypass did not reach normal offer checks';end if;
 update swift_runner_shift_private.shifts set started_at=now()-interval '6 hours',ends_at=now()-interval '1 second' where runner_id=tester and shift_day=d;
 blocked:=false;begin perform public.set_runner_dispatch_active(true);exception when others then if sqlerrm like '%six-hour%' then blocked:=true;else raise;end if;end;
 if not blocked then raise exception 'Shift expiry no longer enforced';end if;
 if position('sunday_closed(u)' in pg_get_functiondef('swift_runner_offer_private.settle(uuid,text)'::regprocedure))=0 then raise exception 'Offer settlement is missing the account exception';end if;
end $$;
select 'PASS Sunday tester access, normal-account denial, JWT spoof rejection, online, cron exclusion, offer preconditions and six-hour expiry' result;