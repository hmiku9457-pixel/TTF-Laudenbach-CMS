-- Requires the original SQL fixture, all versioned migrations, and contract.sql.
\set ON_ERROR_STOP on
do $$
begin
 if has_function_privilege('anon','public.cms_admin_state(uuid)','EXECUTE') or has_function_privilege('authenticated','public.cms_admin_mutate(uuid,text,jsonb,bigint)','EXECUTE') or has_function_privilege('authenticated','public.cms_admin_allowed(uuid)','EXECUTE') then raise exception 'Direct admin RPC access'; end if;
end $$;
set role service_role;
do $$
declare admin uuid:='00000000-0000-0000-0000-000000000005'; editor uuid:='00000000-0000-0000-0000-000000000001'; reader uuid:='00000000-0000-0000-0000-000000000002'; disabled uuid:='00000000-0000-0000-0000-000000000003'; temporary uuid:='00000000-0000-0000-0000-000000000004'; rid uuid; admin_role uuid; reader_role uuid; state jsonb; rev bigint; result jsonb;
begin
 if not public.cms_admin_allowed(admin) or public.cms_admin_allowed(editor) or public.cms_admin_allowed(disabled) or public.cms_admin_allowed(temporary) then raise exception 'Wrong admin eligibility'; end if;
 begin perform public.cms_admin_state(editor); raise exception 'Non-admin state access'; exception when insufficient_privilege then null; end;
 state:=public.cms_admin_state(admin); rev:=(state->>'revision')::bigint;
 select id into admin_role from public.roles where code='admin'; select id into reader_role from public.roles where code='reader';
 begin perform public.cms_admin_mutate(editor,'role-save','{}',rev); raise exception 'Non-admin mutation'; exception when insufficient_privilege then null; end;
 result:=public.cms_admin_mutate(admin,'role-save','{"name":"Test Role","description":"Test","permissions":["news.read","news.create"]}',rev); rid:=(result->>'id')::uuid; rev:=(result->>'revision')::bigint;
 begin perform public.cms_admin_mutate(admin,'role-save','{"name":"Stale","description":"","permissions":[]}',rev-1); raise exception 'Stale write accepted'; exception when serialization_failure then null; end;
 begin perform public.cms_admin_mutate(admin,'role-save','{"name":"Escalation","description":"","permissions":["roles.manage"]}',rev); raise exception 'Protected permission accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cms_admin_mutate(admin,'role-save','{"name":"Unknown","description":"","permissions":["fake.foo"]}',rev); raise exception 'Unknown permission accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cms_admin_mutate(admin,'role-save','{"name":"No read","description":"","permissions":["news.create"]}',rev); raise exception 'Missing read accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cms_admin_mutate(admin,'role-save',jsonb_build_object('id',admin_role,'name','Broken','description','','permissions','[]'::jsonb),rev); raise exception 'Protected role edited'; exception when insufficient_privilege then null; end;
 begin perform public.cms_admin_mutate(admin,'role-delete',jsonb_build_object('id',admin_role),rev); raise exception 'Protected role deleted'; exception when insufficient_privilege then null; end;
 begin perform public.cms_admin_mutate(admin,'user-save',jsonb_build_object('id',admin,'displayName','Admin','active',false,'roleIds',jsonb_build_array(admin_role)),rev); raise exception 'Self-disabled'; exception when insufficient_privilege then null; end;
 begin perform public.cms_admin_mutate(admin,'user-save',jsonb_build_object('id',admin,'displayName','Admin','active',true,'roleIds',jsonb_build_array(rid)),rev); raise exception 'Self-role removed'; exception when insufficient_privilege then null; end;
 result:=public.cms_admin_mutate(admin,'user-save',jsonb_build_object('id',reader,'displayName','Reader','active',true,'roleIds',jsonb_build_array(rid)),rev); rev:=(result->>'revision')::bigint;
 if not exists(select 1 from public.cms_permissions(reader) where code='news.create') or exists(select 1 from public.cms_permissions(reader) where code='teams.read') then raise exception 'Wrong assigned rights'; end if;
 begin perform public.cms_admin_mutate(admin,'role-delete',jsonb_build_object('id',rid),rev); raise exception 'Assigned role deleted'; exception when foreign_key_violation then null; end;
 result:=public.cms_admin_mutate(admin,'user-save',jsonb_build_object('id',reader,'displayName','Reader','active',false,'roleIds',jsonb_build_array(rid)),rev); rev:=(result->>'revision')::bigint;
 if exists(select 1 from public.cms_permissions(reader)) then raise exception 'Disabled user still has access'; end if;
 result:=public.cms_admin_mutate(admin,'user-save',jsonb_build_object('id',reader,'displayName','Reader','active',true,'roleIds',jsonb_build_array(reader_role)),rev); rev:=(result->>'revision')::bigint;
 result:=public.cms_admin_mutate(admin,'role-delete',jsonb_build_object('id',rid),rev); rev:=(result->>'revision')::bigint;
 if exists(select 1 from public.roles where id=rid) then raise exception 'Role not deleted'; end if;
 if (select count(*) from public.audit_log where actor_id=admin and action in ('role.save','role.delete','user.save'))<>5 then raise exception 'Wrong audit event count'; end if;
end $$;
reset role;
select 'SQL admin contract tests passed' as status;
