-- Admin-only role and profile management. Browser roles never get direct RPC access.
begin;
insert into public.cms_settings(key,value) values ('admin_revision','1'::jsonb) on conflict(key) do nothing;

create function public.cms_admin_allowed(p_actor uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.profiles p join public.user_roles ur on ur.user_id=p.id
 join public.roles r on r.id=ur.role_id where p.id=p_actor and p.active and not p.must_change_password
 and r.code='admin' and r.protected)
$$;
revoke all on function public.cms_admin_allowed(uuid) from public,anon,authenticated;
grant execute on function public.cms_admin_allowed(uuid) to service_role;

create function public.cms_admin_state(p_actor uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.cms_admin_allowed(p_actor) then raise exception 'forbidden' using errcode='42501'; end if;
 return jsonb_build_object(
 'revision',(select value from public.cms_settings where key='admin_revision'),
 'roles',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'description',r.description,'protected',r.protected,'permissions',coalesce((select jsonb_agg(rp.permission_code order by rp.permission_code) from public.role_permissions rp where rp.role_id=r.id),'[]'::jsonb),'assignedCount',(select count(*) from public.user_roles ur where ur.role_id=r.id)) order by r.protected desc,r.name),'[]'::jsonb) from public.roles r),
 'permissions',(select jsonb_agg(jsonb_build_object('code',code,'module',module,'action',action) order by module,action) from public.permissions),
 'profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'displayName',p.display_name,'active',p.active,'mustChangePassword',p.must_change_password,'roleIds',coalesce((select jsonb_agg(ur.role_id order by ur.role_id) from public.user_roles ur where ur.user_id=p.id),'[]'::jsonb)) order by p.display_name),'[]'::jsonb) from public.profiles p));
end $$;
revoke all on function public.cms_admin_state(uuid) from public,anon,authenticated;
grant execute on function public.cms_admin_state(uuid) to service_role;

create function public.cms_admin_mutate(p_actor uuid,p_command text,p_payload jsonb,p_revision bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare current_revision bigint; target uuid; name_value text; description_value text; active_value boolean;
 role_ids uuid[]; permission_codes text[]; old_roles uuid[]; role_row public.roles;
begin
 -- Serialize administrator changes and prevent stale edits in two browser tabs.
 select (value #>> '{}')::bigint into strict current_revision from public.cms_settings where key='admin_revision' for update;
 perform 1 from public.profiles where id=p_actor for update;
 if not public.cms_admin_allowed(p_actor) then raise exception 'forbidden' using errcode='42501'; end if;
 if p_revision is distinct from current_revision then raise exception 'version conflict' using errcode='40001'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid payload' using errcode='22023'; end if;
 if p_command='role-save' then
   if jsonb_typeof(p_payload->'name') is distinct from 'string' or jsonb_typeof(p_payload->'description') is distinct from 'string' then raise exception 'invalid role' using errcode='22023'; end if;
   name_value:=btrim(p_payload->>'name'); description_value:=btrim(p_payload->>'description');
   if length(name_value) not between 1 and 80 or length(description_value)>300 or jsonb_typeof(p_payload->'permissions') is distinct from 'array' then raise exception 'invalid role' using errcode='22023'; end if;
   if jsonb_array_length(p_payload->'permissions')>100 or exists(select 1 from jsonb_array_elements(p_payload->'permissions') v where jsonb_typeof(v)<>'string') then raise exception 'invalid permissions' using errcode='22023'; end if;
   select coalesce(array_agg(distinct v),'{}'::text[]) into permission_codes from jsonb_array_elements_text(p_payload->'permissions') v;
   if exists(select 1 from unnest(permission_codes) as v(code) where v.code in ('users.manage','roles.manage') or not exists(select 1 from public.permissions p where p.code=v.code)) then raise exception 'unknown or protected permission' using errcode='22023'; end if;
   if exists(select 1 from public.permissions p where p.code=any(permission_codes) and p.action in ('create','update','delete','publish') and not (p.module||'.read'=any(permission_codes))) then raise exception 'read permission required' using errcode='22023'; end if;
   if p_payload->>'id' is not null then
     target:=(p_payload->>'id')::uuid;
     select * into role_row from public.roles where id=target for update;
     if not found or role_row.protected then raise exception 'protected or missing role' using errcode='42501'; end if;
     -- Draft writes and role changes serialize on affected profiles.
     perform p.id from public.profiles p join public.user_roles ur on ur.user_id=p.id where ur.role_id=target order by p.id for update of p;
   end if;
   if exists(select 1 from public.roles r where lower(r.name)=lower(name_value) and r.id is distinct from target) then raise exception 'duplicate role name' using errcode='22023'; end if;
   if target is null then
     insert into public.roles(code,name,description) values('custom-'||replace(gen_random_uuid()::text,'-',''),name_value,description_value) returning id into target;
   else
     update public.roles set name=name_value,description=description_value where id=target;
   end if;
   delete from public.role_permissions where role_id=target;
   insert into public.role_permissions(role_id,permission_code) select target,unnest(permission_codes);
   insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'role.save','roles',target::text,jsonb_build_object('permissionCount',cardinality(permission_codes)));
 elsif p_command='role-delete' then
   target:=(p_payload->>'id')::uuid;
   select * into role_row from public.roles where id=target for update;
   if not found or role_row.protected then raise exception 'protected or missing role' using errcode='42501'; end if;
   if exists(select 1 from public.user_roles where role_id=target) then raise exception 'role is assigned' using errcode='23503'; end if;
   delete from public.roles where id=target;
   insert into public.audit_log(actor_id,action,module,object_key) values(p_actor,'role.delete','roles',target::text);
 elsif p_command='user-save' then
   target:=(p_payload->>'id')::uuid;
   if target is null or jsonb_typeof(p_payload->'displayName') is distinct from 'string' or jsonb_typeof(p_payload->'active') is distinct from 'boolean' or jsonb_typeof(p_payload->'roleIds') is distinct from 'array' then raise exception 'invalid profile' using errcode='22023'; end if;
   name_value:=btrim(p_payload->>'displayName'); active_value:=(p_payload->>'active')::boolean;
   if length(name_value) not between 1 and 80 or jsonb_array_length(p_payload->'roleIds')>100 or exists(select 1 from jsonb_array_elements(p_payload->'roleIds') v where jsonb_typeof(v)<>'string') then raise exception 'invalid profile' using errcode='22023'; end if;
   select coalesce(array_agg(distinct v::uuid),'{}'::uuid[]) into role_ids from jsonb_array_elements_text(p_payload->'roleIds') v;
   if exists(select 1 from unnest(role_ids) as v(id) where not exists(select 1 from public.roles r where r.id=v.id)) then raise exception 'unknown role' using errcode='22023'; end if;
   if active_value and cardinality(role_ids)=0 then raise exception 'active user requires role' using errcode='22023'; end if;
   if target=p_actor and (not active_value or not exists(select 1 from public.roles r where r.id=any(role_ids) and r.code='admin' and r.protected)) then raise exception 'self lockout prevented' using errcode='42501'; end if;
   perform 1 from public.profiles where id=target for update;
   select coalesce(array_agg(role_id),'{}'::uuid[]) into old_roles from public.user_roles where user_id=target;
   -- Foreign key ensures the profile belongs to an existing Auth user; endpoint verifies confirmation.
   insert into public.profiles(id,display_name,active) values(target,name_value,active_value)
   on conflict(id) do update set display_name=excluded.display_name,active=excluded.active;
   delete from public.user_roles where user_id=target;
   insert into public.user_roles(user_id,role_id) select target,unnest(role_ids);
   insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'user.save','users',target::text,jsonb_build_object('active',active_value,'roleIds',to_jsonb(role_ids),'previousRoleIds',to_jsonb(old_roles)));
 else
   raise exception 'unknown command' using errcode='22023';
 end if;
 update public.cms_settings set value=to_jsonb(current_revision+1),updated_at=now() where key='admin_revision';
 return jsonb_build_object('id',target,'revision',current_revision+1);
exception when invalid_text_representation then raise exception 'invalid identifier' using errcode='22023';
end $$;
revoke all on function public.cms_admin_mutate(uuid,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.cms_admin_mutate(uuid,text,jsonb,bigint) to service_role;
commit;
