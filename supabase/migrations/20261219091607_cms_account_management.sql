-- Account creation and forced password changes, with fail-closed session invalidation.
begin;
alter table public.profiles add column login_valid_after timestamptz not null default '-infinity';
alter table public.profiles add column password_operation uuid;
alter table public.profiles add column password_operation_at timestamptz;
alter table public.profiles add column password_operation_actor uuid;
alter table public.profiles add column password_operation_kind text check(password_operation_kind in ('self','reset'));
alter table public.profiles add constraint password_operation_complete check (
 (password_operation is null and password_operation_at is null and password_operation_actor is null and password_operation_kind is null)
 or (password_operation is not null and password_operation_at is not null and password_operation_actor is not null and password_operation_kind is not null));
-- Read only the existence and creation time of one Auth session. No Auth-table grants or client-visible data.
create schema cms_private;
revoke all on schema cms_private from public,anon,authenticated;
grant usage on schema cms_private to service_role;
create function cms_private.session_is_current(p_user uuid,p_session uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s join public.profiles p on p.id=s.user_id
 where s.id=p_session and s.user_id=p_user and p.active and s.created_at>=p.login_valid_after)
$$;
revoke all on function cms_private.session_is_current(uuid,uuid) from public,anon,authenticated;
grant execute on function cms_private.session_is_current(uuid,uuid) to service_role;
create function public.cms_session_valid(p_user uuid,p_session uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select cms_private.session_is_current(p_user,p_session)
$$;
revoke all on function public.cms_session_valid(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cms_session_valid(uuid,uuid) to service_role;

create function public.cms_account_create_profile(p_actor uuid,p_new_user uuid,p_name text,p_roles uuid[],p_revision bigint,p_session uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare rev bigint; normalized_roles uuid[];
begin
 select (value #>> '{}')::bigint into strict rev from public.cms_settings where key='admin_revision' for update;
 perform 1 from public.profiles where id=p_actor for update;
 if not public.cms_admin_allowed(p_actor) or not cms_private.session_is_current(p_actor,p_session) then raise exception 'forbidden' using errcode='42501'; end if;
 if p_revision is distinct from rev then raise exception 'version conflict' using errcode='40001'; end if;
 if p_new_user is null or p_name is null or length(btrim(p_name)) not between 1 and 80 or p_roles is null or cardinality(p_roles) not between 1 and 100 or array_position(p_roles,null) is not null then raise exception 'invalid account' using errcode='22023'; end if;
 select array_agg(distinct v.id) into normalized_roles from unnest(p_roles) as v(id);
 if exists(select 1 from unnest(normalized_roles) as v(id) where not exists(select 1 from public.roles r where r.id=v.id)) then raise exception 'unknown role' using errcode='22023'; end if;
 -- Auth user is created through Supabase Admin API before this transaction. FK prevents fabrication.
 insert into public.profiles(id,display_name,active,must_change_password,login_valid_after) values(p_new_user,btrim(p_name),true,true,clock_timestamp());
 insert into public.user_roles(user_id,role_id) select p_new_user,unnest(normalized_roles);
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'account.create','users',p_new_user::text,jsonb_build_object('temporaryPassword',true,'roleIds',to_jsonb(normalized_roles)));
 update public.cms_settings set value=to_jsonb(rev+1),updated_at=now() where key='admin_revision';
 return jsonb_build_object('id',p_new_user,'revision',rev+1);
end $$;
revoke all on function public.cms_account_create_profile(uuid,uuid,text,uuid[],bigint,uuid) from public,anon,authenticated;
grant execute on function public.cms_account_create_profile(uuid,uuid,text,uuid[],bigint,uuid) to service_role;

create function public.cms_password_prepare(p_actor uuid,p_target uuid,p_kind text,p_revision bigint,p_session uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare target public.profiles; rev bigint; operation uuid:=gen_random_uuid();
begin
 select (value #>> '{}')::bigint into strict rev from public.cms_settings where key='admin_revision' for update;
 -- Lock each actor before authorization; all administrative writes use the same lock order.
 perform 1 from public.profiles where id=p_actor for update;
 if not cms_private.session_is_current(p_actor,p_session) then raise exception 'stale session' using errcode='42501'; end if;
 if p_kind='reset' then
   if not public.cms_admin_allowed(p_actor) or p_actor=p_target then raise exception 'forbidden' using errcode='42501'; end if;
   if p_revision is distinct from rev then raise exception 'version conflict' using errcode='40001'; end if;
 elsif p_kind='self' then
   if p_actor is distinct from p_target or not exists(select 1 from public.profiles p where p.id=p_actor and p.active) then raise exception 'forbidden' using errcode='42501'; end if;
 else raise exception 'invalid operation' using errcode='22023'; end if;
 select * into target from public.profiles where id=p_target for update;
 if not found then raise exception 'profile missing' using errcode='22023'; end if;
 -- A stuck operation can be safely recovered with a new verified login/reset after five minutes.
 if target.password_operation is not null and target.password_operation_at>clock_timestamp()-interval '5 minutes' then raise exception 'password operation in progress' using errcode='40001'; end if;
 update public.profiles set must_change_password=true,login_valid_after=clock_timestamp(),password_operation=operation,password_operation_at=clock_timestamp(),password_operation_actor=p_actor,password_operation_kind=p_kind where id=p_target;
 update public.cms_settings set value=to_jsonb(rev+1),updated_at=now() where key='admin_revision';
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'password.prepare','users',p_target::text,jsonb_build_object('kind',p_kind));
 return operation;
end $$;
revoke all on function public.cms_password_prepare(uuid,uuid,text,bigint,uuid) from public,anon,authenticated;
grant execute on function public.cms_password_prepare(uuid,uuid,text,bigint,uuid) to service_role;

create function public.cms_password_finish(p_actor uuid,p_target uuid,p_operation uuid,p_success boolean) returns boolean
language plpgsql security invoker set search_path='' as $$
declare target public.profiles; rev bigint;
begin
 select (value #>> '{}')::bigint into strict rev from public.cms_settings where key='admin_revision' for update;
 select * into target from public.profiles where id=p_target for update;
 if not found or p_operation is null or target.password_operation is distinct from p_operation or target.password_operation_actor is distinct from p_actor or p_success is null then raise exception 'password operation mismatch' using errcode='40001'; end if;
 -- Clear pending state only for the exact operation; on failure remain restricted.
 update public.profiles set must_change_password=(target.password_operation_kind='reset' or not p_success),login_valid_after=clock_timestamp(),password_operation=null,password_operation_at=null,password_operation_actor=null,password_operation_kind=null where id=p_target;
 update public.cms_settings set value=to_jsonb(rev+1),updated_at=now() where key='admin_revision';
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_actor,'password.finish','users',p_target::text,jsonb_build_object('kind',target.password_operation_kind,'success',p_success));
 return true;
end $$;
revoke all on function public.cms_password_finish(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.cms_password_finish(uuid,uuid,uuid,boolean) to service_role;
create or replace function public.cms_admin_state(p_actor uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if not public.cms_admin_allowed(p_actor) then raise exception 'forbidden' using errcode='42501'; end if;
 return jsonb_build_object(
 'revision',(select value from public.cms_settings where key='admin_revision'),
 'roles',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'description',r.description,'protected',r.protected,'permissions',coalesce((select jsonb_agg(rp.permission_code order by rp.permission_code) from public.role_permissions rp where rp.role_id=r.id),'[]'::jsonb),'assignedCount',(select count(*) from public.user_roles ur where ur.role_id=r.id)) order by r.protected desc,r.name),'[]'::jsonb) from public.roles r),
 'permissions',(select jsonb_agg(jsonb_build_object('code',code,'module',module,'action',action) order by module,action) from public.permissions),
 'profiles',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'displayName',p.display_name,'active',p.active,'mustChangePassword',p.must_change_password,'passwordPending',p.password_operation is not null and p.password_operation_at>now()-interval '5 minutes','roleIds',coalesce((select jsonb_agg(ur.role_id order by ur.role_id) from public.user_roles ur where ur.user_id=p.id),'[]'::jsonb)) order by p.display_name),'[]'::jsonb) from public.profiles p));
end $$;
revoke all on function public.cms_admin_state(uuid) from public,anon,authenticated;
grant execute on function public.cms_admin_state(uuid) to service_role;

commit;
