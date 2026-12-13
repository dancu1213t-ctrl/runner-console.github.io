do $$
declare actor uuid; worker uuid; fid uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); d jsonb; a jsonb; b jsonb; denied boolean;
begin
 select id into actor from public.profiles where role='admin' and active limit 1;
 select p.id into worker from public.profiles p join public.swift_worker_applications x on x.user_id=p.id and x.status='approved' where p.active and x.kind in ('runner','driver') limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 d:='{"kind":"no_entry","label":"Rollback QA road","notes":"Test only","color":"#ff8a32","size":32,"geometry":{"type":"LineString","coordinates":[[-88.56,18.08],[-88.561,18.081]]},"directions":[],"active":true}'::jsonb;
 a:=public.swift_map_save(fid,0,d,req);
 b:=public.swift_map_save(fid,0,d,req);
 if a<>b or (a->>'version')::int<>1 then raise exception 'Retry idempotency failed'; end if;
 denied:=false;begin perform public.swift_map_save(fid,0,d,gen_random_uuid());exception when serialization_failure then denied:=true;end;
 if not denied then raise exception 'Stale write was accepted'; end if;
 denied:=false;begin perform public.swift_map_save(fid,1,d||'{"label":"changed"}',req);exception when others then denied:=true;end;
 if not denied then raise exception 'Mismatched retry was accepted'; end if;
 denied:=false;begin perform public.swift_map_save(gen_random_uuid(),0,jsonb_set(d,'{geometry,coordinates}','[[999,18],[1,2]]'),gen_random_uuid());exception when others then denied:=true;end;
 if not denied then raise exception 'Invalid coordinates accepted'; end if;
 denied:=false;begin perform public.swift_map_save(gen_random_uuid(),0,d,gen_random_uuid(),'data:image/png;base64,AAAA');exception when others then denied:=true;end;
 if not denied then raise exception 'Invalid PNG accepted'; end if;
 a:=public.swift_map_save(fid,1,d||'{"active":false}',gen_random_uuid());
 if exists(select 1 from jsonb_array_elements(public.swift_map_features()->'features') x where x->>'id'=fid::text) then raise exception 'Archived feature exposed'; end if;
 if not exists(select 1 from jsonb_array_elements(public.swift_map_features(null,true)->'features') x where x->>'id'=fid::text and x->>'active'='false') then raise exception 'Admin cannot restore'; end if;
 a:=public.swift_map_save(fid,2,d,gen_random_uuid());
 if (a->>'version')::int<>3 then raise exception 'Restore failed'; end if;
 b:=public.swift_map_features((a->>'revision')::bigint);
 if b->>'unchanged'<>'true' then raise exception 'Revision polling failed'; end if;
 perform set_config('request.jwt.claim.sub',worker::text,true);
 b:=public.swift_map_features();
 if jsonb_array_length(b->'features')<5 then raise exception 'Approved worker cannot read shared markers'; end if;
 denied:=false;begin perform public.swift_map_save(fid,3,d,gen_random_uuid());exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Worker can edit markers'; end if;
 denied:=false;begin perform public.swift_map_features(null,true);exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Worker can read admin list'; end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 denied:=false;begin perform public.swift_map_features();exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Unapproved account can read'; end if;
 if has_function_privilege('anon','public.swift_map_save(uuid,integer,jsonb,uuid,text)','execute') or has_schema_privilege('authenticated','swift_map_private','usage') then raise exception 'Private privileges are exposed'; end if;
end $$;
select 'PASS: auth, shared worker read, save, retry, stale edit, PNG/coordinate validation, archive/restore and revision polling' as result;

