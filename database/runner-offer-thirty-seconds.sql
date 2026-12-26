-- New offers get thirty seconds. Existing deadlines and assignments are retained.
do $change$
declare definition text;
begin
 select pg_get_functiondef('public.swift_runner_offer(text)'::regprocedure) into definition;
 if position('at_time+interval ''45 seconds''' in definition)=0 then raise exception 'Offer deadline source changed; inspect before applying';end if;
 definition:=replace(definition,'at_time+interval ''45 seconds''','at_time+interval ''30 seconds''');
 definition:=replace(definition,'''seconds'',45','''seconds'',greatest(1,round(extract(epoch from (r.expires_at-r.presented_at))))::integer');
 execute definition;
 select pg_get_functiondef('public.claim_run(text)'::regprocedure) into definition;
 execute replace(definition,'The 45-second offer has expired or is not open. Refresh your available runs.','This offer has expired or is not open. Refresh your available runs.');
 select pg_get_functiondef('swift_runner_offer_private.settle(uuid,text)'::regprocedure) into definition;
 execute replace(definition,'''seconds'',45','''seconds'',greatest(1,round(extract(epoch from (r.expires_at-r.presented_at))))::integer');
end $change$;
