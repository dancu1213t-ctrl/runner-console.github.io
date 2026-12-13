-- Shared map annotations. These do not change Google route calculations.
create schema swift_map_private;
revoke all on schema swift_map_private from public, anon, authenticated;
create table swift_map_private.icons(hash text primary key, png text not null, created_at timestamptz not null default now());
create table swift_map_private.features(
 id uuid primary key default gen_random_uuid(), data jsonb not null,
 active boolean not null default true, version integer not null default 1,
 revision bigint not null, updated_at timestamptz not null default now(), updated_by uuid
);
create table swift_map_private.requests(id uuid primary key, actor uuid not null, digest text not null, result jsonb not null);
create table swift_map_private.audit(id bigint generated always as identity primary key, feature_id uuid not null, actor uuid, changed_at timestamptz not null default now(), before_data jsonb, after_data jsonb);
alter table swift_map_private.icons enable row level security;
alter table swift_map_private.features enable row level security;
alter table swift_map_private.requests enable row level security;
alter table swift_map_private.audit enable row level security;
revoke all on all tables in schema swift_map_private from public, anon, authenticated;
revoke all on all sequences in schema swift_map_private from public, anon, authenticated;

create function swift_map_private.authorize(admin_only boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.swift_worker_kind(),'') not in ('admin','runner','driver')
 or (admin_only and public.swift_worker_kind() is distinct from 'admin') then
 raise exception 'Map access is not available for this account' using errcode='42501'; end if;
end $$;

create function swift_map_private.feature_json(f swift_map_private.features) returns jsonb
language sql immutable set search_path='' as $$
 select f.data || jsonb_build_object('id',f.id,'active',f.active,'version',f.version,'updated_at',f.updated_at);
$$;

create function public.swift_map_features(p_revision bigint default null, p_admin boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rev bigint; rows jsonb;
begin
 perform swift_map_private.authorize(p_admin);
 select coalesce(max(revision),0) into rev from swift_map_private.features;
 if p_revision=rev then return jsonb_build_object('revision',rev,'unchanged',true); end if;
 select coalesce(jsonb_agg(swift_map_private.feature_json(f) order by f.updated_at desc),'[]') into rows
 from swift_map_private.features f where p_admin or active;
 return jsonb_build_object('revision',rev,'features',rows);
end $$;

create function public.swift_map_icons(p_hashes text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform swift_map_private.authorize();
 if coalesce(cardinality(p_hashes),0)>32 then raise exception 'Too many icons requested'; end if;
 select coalesce(jsonb_object_agg(i.hash,i.png),'{}') into result from swift_map_private.icons i
 where i.hash=any(p_hashes) and exists(select 1 from swift_map_private.features f
 where f.data->>'icon_hash'=i.hash and (f.active or public.swift_worker_kind()='admin'));
 return result;
end $$;

create function public.swift_map_save(p_id uuid, p_version integer, p_data jsonb, p_request uuid, p_png text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old swift_map_private.features; saved swift_map_private.features; request_row swift_map_private.requests;
 d jsonb; g jsonb; coords jsonb; pt jsonb; dirs jsonb; icon text; bytes bytea; w bigint; h bigint;
 rev bigint; request_digest text; result jsonb; active_value boolean;
begin
 perform swift_map_private.authorize(true);
 if p_id is null or p_request is null or p_version is null or p_data is null then raise exception 'Missing map save details'; end if;
 if octet_length(p_data::text)>24000 or coalesce(octet_length(p_png),0)>60000 then raise exception 'Map feature is too large'; end if;
 request_digest:=encode(sha256(convert_to(jsonb_build_array(p_id,p_version,p_data,p_png)::text,'UTF8')),'hex');
 -- Serialize revisions and retry requests; a published save is atomic.
 perform pg_advisory_xact_lock(78241963);
 select * into request_row from swift_map_private.requests where id=p_request;
 if found then
   if request_row.actor<>auth.uid() or request_row.digest<>request_digest then raise exception 'Save request does not match'; end if;
   return request_row.result;
 end if;
 select * into old from swift_map_private.features where id=p_id;
 if (old.id is null and p_version<>0) or (old.id is not null and old.version<>p_version) then
 raise exception 'This marker changed. Refresh saved markers and reopen it before saving.' using errcode='40001'; end if;
 if old.id is null and (select count(*) from swift_map_private.features)>=1000 then raise exception 'Map has reached 1000 saved markers'; end if;
 if jsonb_typeof(p_data)<>'object' or coalesce(p_data->>'kind','') not in ('custom','place','stop','no_entry','busy','pedestrian','signal') then raise exception 'Choose a valid marker type'; end if;
 if length(btrim(coalesce(p_data->>'label','')))=0 or length(p_data->>'label')>100 or length(coalesce(p_data->>'notes',''))>500 then raise exception 'Use a name up to 100 characters and notes up to 500'; end if;
 if coalesce(p_data->>'color','') !~ '^#[0-9A-Fa-f]{6}$' or coalesce(p_data->>'size','') !~ '^[0-9]{2}$' or (p_data->>'size')::int not between 16 and 72 then raise exception 'Invalid marker appearance'; end if;
 g:=p_data->'geometry'; coords:=g->'coordinates';
 if coalesce(g->>'type','') not in ('Point','LineString') or jsonb_typeof(coords) is distinct from 'array' then raise exception 'Place a point or trace a road'; end if;
 if g->>'type'='LineString' and (p_data->>'kind' not in ('no_entry','busy','pedestrian') or jsonb_array_length(coords) not between 2 and 128) then raise exception 'Road lines need 2 to 128 points'; end if;
 if g->>'type'='Point' then coords:=jsonb_build_array(coords); end if;
 for pt in select value from jsonb_array_elements(coords) loop
   if jsonb_typeof(pt) is distinct from 'array' then raise exception 'Invalid coordinates'; end if;
   if jsonb_array_length(pt)<>2 or jsonb_typeof(pt->0) is distinct from 'number' or jsonb_typeof(pt->1) is distinct from 'number' then raise exception 'Invalid coordinates'; end if;
   if (pt->>0)::numeric not between -180 and 180 or (pt->>1)::numeric not between -90 and 90 then raise exception 'Coordinates are out of bounds'; end if;
 end loop;
 dirs:=coalesce(p_data->'directions','[]');
 if jsonb_typeof(dirs) is distinct from 'array' then raise exception 'Invalid signal directions'; end if;
 if jsonb_array_length(dirs)>4 or exists(select 1 from jsonb_array_elements_text(dirs) x where x not in ('N','E','S','W')) then raise exception 'Invalid signal directions'; end if;
 icon:=nullif(p_data->>'icon_hash','');
 if p_png is not null then
   if p_png !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' then raise exception 'Upload a PNG icon'; end if;
   bytes:=decode(substr(p_png,23),'base64');
   if length(bytes)<33 or encode(substring(bytes from 1 for 8),'hex')<>'89504e470d0a1a0a' or encode(substring(bytes from 13 for 4),'hex')<>'49484452' then raise exception 'Invalid PNG file'; end if;
   w:=get_byte(bytes,16)::bigint*16777216+get_byte(bytes,17)*65536+get_byte(bytes,18)*256+get_byte(bytes,19);
   h:=get_byte(bytes,20)::bigint*16777216+get_byte(bytes,21)*65536+get_byte(bytes,22)*256+get_byte(bytes,23);
   if w not between 1 and 96 or h not between 1 and 96 then raise exception 'PNG must be no larger than 96 by 96 pixels'; end if;
   icon:=encode(sha256(bytes),'hex');
   insert into swift_map_private.icons(hash,png) values(icon,p_png) on conflict do nothing;
 end if;
 if icon is not null and not exists(select 1 from swift_map_private.icons where hash=icon) then raise exception 'Icon is unavailable; upload it again'; end if;
 if p_data->>'kind'='custom' and icon is null then raise exception 'Upload a PNG for a custom marker'; end if;
 active_value:=coalesce((p_data->>'active')::boolean,true);
 d:=jsonb_build_object('kind',p_data->>'kind','label',btrim(p_data->>'label'),'notes',coalesce(p_data->>'notes',''),'geometry',g,'color',lower(p_data->>'color'),'size',(p_data->>'size')::int,'directions',dirs,'icon_hash',icon);
 select coalesce(max(revision),0)+1 into rev from swift_map_private.features;
 insert into swift_map_private.features(id,data,active,version,revision,updated_by)
 values(p_id,d,active_value,1,rev,auth.uid()) on conflict(id) do update set data=excluded.data,active=excluded.active,version=swift_map_private.features.version+1,revision=excluded.revision,updated_at=clock_timestamp(),updated_by=auth.uid() returning * into saved;
 result:=swift_map_private.feature_json(saved)||jsonb_build_object('revision',rev);
 insert into swift_map_private.audit(feature_id,actor,before_data,after_data) values(p_id,auth.uid(),case when old.id is not null then swift_map_private.feature_json(old) end,result);
 insert into swift_map_private.requests values(p_request,auth.uid(),request_digest,result);
 return result;
end $$;

revoke all on all functions in schema swift_map_private from public, anon, authenticated;
revoke all on function public.swift_map_features(bigint,boolean),public.swift_map_icons(text[]),public.swift_map_save(uuid,integer,jsonb,uuid,text) from public, anon;
grant execute on function public.swift_map_features(bigint,boolean),public.swift_map_icons(text[]),public.swift_map_save(uuid,integer,jsonb,uuid,text) to authenticated;

-- Existing user-supplied signals become editable shared annotations.
insert into swift_map_private.features(data,revision)
select jsonb_build_object('kind','signal','label',s.label,'notes','Saved signal location. Live light colour and countdown are not available.','geometry',jsonb_build_object('type','Point','coordinates',jsonb_build_array(s.lng,s.lat)),'directions',s.dirs,'size',32,'color','#f2b16a','icon_hash',null),s.rev
from (values
 ('Traffic signal · south / east',18.082782444128075,-88.56031910451908,'["S","E"]'::jsonb,1),
 ('Traffic signal · west / north',18.08275603234475,-88.560434622378,'["W","N"]'::jsonb,2),
 ('Traffic signal · east / south',18.079181179556976,-88.56174357563708,'["E","S"]'::jsonb,3),
 ('Traffic signal · north',18.0790767708924,-88.56192378339112,'["N"]'::jsonb,4)
) as s(label,lat,lng,dirs,rev);
notify pgrst, 'reload schema';

