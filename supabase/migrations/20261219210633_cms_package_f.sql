begin;
-- Explicit opt-in for self-publication; other roles retain their existing rights and
-- can be assigned self-publication independently after review. Administrator only by default.
insert into public.permissions(code,module,action)
select module||'.publish_self',module,'publish_self' from public.permissions where action='publish' on conflict do nothing;
insert into public.role_permissions(role_id,permission_code)
select r.id,p.code from public.roles r cross join public.permissions p where r.code='admin' and p.action='publish_self' on conflict do nothing;
update public.cms_settings set value=to_jsonb((value #>> '{}')::bigint+1),updated_at=now() where key='admin_revision';
create or replace function public.cms_begin_publication(p_user uuid,p_items jsonb,p_head text,p_idempotency uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare item jsonb; d public.drafts; snapshot jsonb:='[]'; job uuid; n integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(197872321);
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found then raise exception 'forbidden' using errcode='42501'; end if;
 if not exists(select 1 from public.cms_settings where key='production_writes_enabled' and value='true'::jsonb) then raise exception 'publishing disabled' using errcode='42501'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 or p_head !~ '^[a-f0-9]{40}$' then raise exception 'invalid selection' using errcode='22023'; end if;
 if exists(select 1 from public.publication_jobs where state in ('committing','uncertain')) then raise exception 'publication pending reconciliation' using errcode='40001'; end if;
 if exists(select 1 from public.publication_jobs where actor_id=p_user and idempotency_key=p_idempotency) then raise exception 'duplicate publication' using errcode='40001'; end if;
 for item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
  select * into d from public.drafts where id=(item->>'id')::uuid for update;
  if not found or d.version is distinct from (item->>'version')::bigint or not d.ready_for_publication then raise exception 'version conflict' using errcode='40001'; end if;
  if not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.read')
  or not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish')
  or (d.owner_id=p_user and not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish_self'))
  or (d.owner_id<>p_user and not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish_others'))
  then raise exception 'forbidden' using errcode='42501'; end if;
  snapshot:=snapshot||jsonb_build_array(to_jsonb(d));
 end loop;
 select count(distinct value->>'id') into n from jsonb_array_elements(snapshot);
 if n<>jsonb_array_length(snapshot) then raise exception 'duplicate draft' using errcode='22023'; end if;
 insert into public.publication_jobs(actor_id,draft_version,snapshot,idempotency_key,state,base_revision)
 values(p_user,0,snapshot,p_idempotency,'committing',p_head) returning id into job;
 insert into public.audit_log(actor_id,action,metadata) values(p_user,'publication.start',jsonb_build_object('job',job,'count',n));
 return job;
end $$;

create or replace function public.cms_admin_mutate(p_actor uuid,p_command text,p_payload jsonb,p_revision bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare current_revision bigint; target uuid; name_value text; description_value text; active_value boolean;
 role_ids uuid[]; permission_codes text[]; old_roles uuid[]; old_permissions text[]; role_row public.roles;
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
   if exists(select 1 from public.permissions p where p.code=any(permission_codes) and p.action in ('create','update','delete','publish','publish_self','publish_others') and not (p.module||'.read'=any(permission_codes))) then raise exception 'read permission required' using errcode='22023'; end if;
   if exists(select 1 from public.permissions p where p.code=any(permission_codes) and p.action in ('publish_self','publish_others') and not (p.module||'.publish'=any(permission_codes))) then raise exception 'publish permission required' using errcode='22023'; end if;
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
   select coalesce(array_agg(permission_code order by permission_code),'{}'::text[]) into old_permissions from public.role_permissions where role_id=target;
   delete from public.role_permissions where role_id=target;
   insert into public.role_permissions(role_id,permission_code) select target,unnest(permission_codes);
   insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'role.save','roles',target::text,jsonb_build_object('roleName',name_value,'permissionCount',cardinality(permission_codes),'permissionCodes',to_jsonb(permission_codes),'previousPermissionCodes',to_jsonb(old_permissions)));
 elsif p_command='role-delete' then
   target:=(p_payload->>'id')::uuid;
   select * into role_row from public.roles where id=target for update;
   if not found or role_row.protected then raise exception 'protected or missing role' using errcode='42501'; end if;
   if exists(select 1 from public.user_roles where role_id=target) then raise exception 'role is assigned' using errcode='23503'; end if;
   delete from public.roles where id=target;
   insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'role.delete','roles',target::text,jsonb_build_object('roleName',role_row.name));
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

-- Record the exact observed production marker, never infer success from a Git commit.
create function public.cms_mark_publication_live(p_commit text) returns integer
language plpgsql security invoker set search_path='' as $$
declare j public.publication_jobs; n integer:=0;
begin
 if p_commit is null or p_commit !~ '^[a-f0-9]{40}$' then raise exception 'invalid commit' using errcode='22023'; end if;
 for j in update public.publication_jobs set state='published',updated_at=now() where state='committed' and commit_sha=p_commit returning * loop
  insert into public.audit_log(actor_id,action,metadata) values(j.actor_id,'publication.published',jsonb_build_object('job',j.id,'commit',p_commit));n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.cms_mark_publication_live(text) from public,anon,authenticated;
grant execute on function public.cms_mark_publication_live(text) to service_role;
-- Audit pagination with an explicit permission check and metadata-only projection.
-- Raw draft snapshots and password material never leave this function.
create function public.cms_audit_page(p_user uuid,p_before bigint,p_group text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
 if not exists(select 1 from public.cms_permissions(p_user) where code='audit.read') then raise exception 'forbidden' using errcode='42501'; end if;
 if p_group not in ('all','draft','publication','administration','import') or p_group is null then raise exception 'invalid filter' using errcode='22023'; end if;
 select coalesce(jsonb_agg(to_jsonb(row_data) order by row_data.id desc),'[]'::jsonb) into result from (
 select a.id,a.created_at,a.action,a.module,a.object_key,coalesce(actor.display_name,'Unbekannt') as actor_name,
 coalesce(a.metadata->>'roleName',target.display_name,rl.name,a.object_key) as object_label,
 coalesce((select jsonb_object_agg(k,v) from jsonb_each(a.metadata) as e(k,v) where k in ('version','operation','ready','job','commit','count','permissionCount','permissionCodes','previousPermissionCodes','active','roleIds','previousRoleIds','kind','success','source')),'{}'::jsonb) as metadata,
 coalesce((select jsonb_agg(jsonb_build_object('module',x->>'module','objectKey',x->>'object_key','version',x->'version','author',coalesce(author.display_name,'Unbekannt'))) from jsonb_array_elements(case when jsonb_typeof(j.snapshot)='array' then j.snapshot else '[]'::jsonb end) x left join public.profiles author on author.id::text=x->>'owner_id'),'[]'::jsonb) as objects
 from public.audit_log a left join public.profiles actor on actor.id=a.actor_id
 left join public.profiles target on a.module='users' and target.id::text=a.object_key
 left join public.roles rl on a.module='roles' and rl.id::text=a.object_key
 left join public.publication_jobs j on a.action like 'publication.%' and j.id::text=a.metadata->>'job'
 where (p_before is null or a.id<p_before) and (p_group='all' or p_group='draft' and a.action like 'draft.%' or p_group='publication' and a.action like 'publication.%' or p_group='administration' and a.action ~ '^(role|user|account|password)\.' or p_group='import' and a.action like 'import.%')
 order by a.id desc limit 51
 ) row_data;
 return result;
end $$;
revoke all on function public.cms_audit_page(uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.cms_audit_page(uuid,bigint,text) to service_role;
-- Import metadata is added atomically only with a successful versioned draft save.
create function public.cms_save_import_draft(p_user uuid,p_module text,p_key text,p_content jsonb,p_operation text,p_base text,p_version bigint) returns public.drafts
language plpgsql security invoker set search_path='' as $$
declare d public.drafts;
begin
 if p_module not in ('results','tables','schedules','ranking') then raise exception 'invalid import module' using errcode='22023'; end if;
 d:=public.cms_save_draft(p_user,p_module,p_key,p_content,p_operation,p_base,p_version);
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'import.reviewed',p_module,p_key,jsonb_build_object('source','screenshot-text','version',d.version));
 return d;
end $$;
revoke all on function public.cms_save_import_draft(uuid,text,text,jsonb,text,text,bigint) from public,anon,authenticated;
grant execute on function public.cms_save_import_draft(uuid,text,text,jsonb,text,text,bigint) to service_role;
commit;
