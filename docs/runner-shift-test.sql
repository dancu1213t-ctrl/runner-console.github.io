do $$
declare u uuid;first_end timestamptz;again_end timestamptz;r jsonb;now_at timestamptz:=now();
begin
 select p.id into u from public.profiles p join public.runner_profile_photos f on f.runner_id=p.id where p.role='runner' and p.active limit 1;
 if u is null then raise exception 'No approved runner fixture available';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 update public.profiles set dispatch_active=false where id=u;
 delete from swift_runner_shift_private.shifts where runner_id=u;
 perform public.set_runner_dispatch_active(true);
 r:=public.swift_runner_shift_status();first_end:=(r->>'ends_at')::timestamptz;
 if not (r->>'started')::boolean or (r->>'expired')::boolean or first_end>now_at+interval '6 hours' then raise exception 'Shift start failed';end if;
 perform public.set_runner_dispatch_active(false);perform public.set_runner_dispatch_active(true);
 again_end:=(public.swift_runner_shift_status()->>'ends_at')::timestamptz;
 if first_end<>again_end then raise exception 'Offline or reconnect reset the shift';end if;
 update swift_runner_shift_private.shifts set started_at=now_at-interval '6 hours 1 minute',ends_at=now_at-interval '1 minute' where runner_id=u;
 r:=public.swift_runner_shift_status();
 if not (r->>'expired')::boolean or (r->>'online')::boolean then raise exception 'Expired shift stayed online';end if;
 begin perform public.set_runner_dispatch_active(true);raise exception 'Expired restart allowed';exception when others then if sqlerrm not like 'Your six-hour shift has ended%' then raise;end if;end;
 begin perform public.claim_run('shift-regression-no-order');raise exception 'Expired claim allowed';exception when others then if sqlerrm not like 'Your six-hour shift is unavailable%' then raise;end if;end;
 begin update public.profiles set dispatch_active=true where id=u;raise exception 'Direct online bypass allowed';exception when others then if sqlerrm not like 'Start an eligible six-hour shift%' then raise;end if;end;
 r:=public.swift_runner_day();if not r?'today_earned' or not r?'payout_due' or not r?'fee_owed' then raise exception 'Missing earnings fields';end if;
 r:=swift_runner_shift_private.status(u,'2026-12-13 06:01:00+00');
 if (r->>'day')<>'2026-12-13' or (r->>'started')::boolean then raise exception 'Belize midnight rollover failed';end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin perform public.swift_runner_day();raise exception 'Anonymous earnings allowed';exception when others then if sqlerrm<>'Approved runner access required' then raise;end if;end;
 begin perform public.swift_runner_shift_status();raise exception 'Anonymous shift allowed';exception when others then if sqlerrm<>'Approved runner access required' then raise;end if;end;
end $$;
select 'PASS shift deadline, offline/reconnect, expiration, direct bypass, earnings access and midnight reset' as result;