-- Requires fixture.sql and all versioned migrations in an empty test database.
\set ON_ERROR_STOP on
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004'),('00000000-0000-0000-0000-000000000005');
insert into public.profiles(id,active,must_change_password) values
 ('00000000-0000-0000-0000-000000000001',true,false),
 ('00000000-0000-0000-0000-000000000002',true,false),
 ('00000000-0000-0000-0000-000000000003',false,false),
 ('00000000-0000-0000-0000-000000000004',true,true),
 ('00000000-0000-0000-0000-000000000005',true,false);
insert into public.user_roles(user_id,role_id)
select '00000000-0000-0000-0000-000000000001'::uuid,id from public.roles where code='editor'
union all select '00000000-0000-0000-0000-000000000002'::uuid,id from public.roles where code='reader'
union all select '00000000-0000-0000-0000-000000000003'::uuid,id from public.roles where code='admin'
union all select '00000000-0000-0000-0000-000000000004'::uuid,id from public.roles where code='admin'
union all select '00000000-0000-0000-0000-000000000005'::uuid,id from public.roles where code='admin';
do $$
begin
 if exists(select 1 from pg_tables where schemaname='public' and tablename in ('profiles','drafts','roles','audit_log') and not rowsecurity) then raise exception 'RLS missing'; end if;
 if has_table_privilege('authenticated','public.drafts','SELECT') or has_table_privilege('anon','public.profiles','SELECT') or has_function_privilege('authenticated','public.cms_permissions(uuid)','EXECUTE') then raise exception 'Client can bypass API'; end if;
 if exists(select 1 from storage.buckets where public) then raise exception 'Public bucket'; end if;
 if has_table_privilege('service_role','public.audit_log','UPDATE') or has_table_privilege('service_role','public.audit_log','DELETE') or has_table_privilege('service_role','public.audit_log','TRUNCATE') then raise exception 'Audit log is mutable by service role'; end if;
end $$;
set role service_role;
do $$
declare editor uuid:='00000000-0000-0000-0000-000000000001'; reader uuid:='00000000-0000-0000-0000-000000000002'; disabled uuid:='00000000-0000-0000-0000-000000000003'; temporary uuid:='00000000-0000-0000-0000-000000000004'; admin uuid:='00000000-0000-0000-0000-000000000005'; d public.drafts;
begin
 if not exists(select 1 from public.cms_permissions(editor) where code='news.create') or exists(select 1 from public.cms_permissions(editor) where code='news.publish') then raise exception 'Editor rights wrong'; end if;
 if exists(select 1 from public.cms_permissions(disabled)) or exists(select 1 from public.cms_permissions(temporary)) then raise exception 'Disabled/temp user still has rights'; end if;
 d:=public.cms_save_draft(editor,'news','news:test','{"title":"Test"}','create',null,0);
 if d.version<>1 then raise exception 'Initial version wrong'; end if;
 begin perform public.cms_save_draft(editor,'news','news:test','{}','create',null,0); raise exception 'Stale write accepted'; exception when serialization_failure then null; end;
 begin perform public.cms_save_draft(reader,'news','news:test','{}','create',null,0); raise exception 'Reader write accepted'; exception when insufficient_privilege then null; end;
 begin perform public.cms_save_draft(editor,'news','news:../secret','{}','create',null,0); raise exception 'Path traversal accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cms_save_draft(disabled,'news','news:disabled','{}','create',null,0); raise exception 'Disabled write accepted'; exception when insufficient_privilege then null; end;
 if (select count(*) from public.cms_list_drafts(reader))<>0 then raise exception 'Reader sees foreign draft'; end if;
 if (select count(*) from public.cms_list_drafts(admin))<>1 then raise exception 'Publisher cannot see draft'; end if;
 d:=public.cms_save_draft(editor,'news','news:test','{"title":"Updated"}','create',null,1);
 if d.version<>2 then raise exception 'Updated version wrong'; end if;
 begin perform public.cms_discard_draft(editor,d.id,1); raise exception 'Stale discard accepted'; exception when serialization_failure then null; end;
 perform public.cms_discard_draft(editor,d.id,2);
 if (select count(*) from public.cms_list_drafts(editor))<>0 then raise exception 'Discard failed'; end if;
 if (select count(*) from public.audit_log where actor_id=editor)<>3 then raise exception 'Audit not atomic'; end if;
end $$;
reset role;
select 'SQL draft contract tests passed' as status;
