\set ON_ERROR_STOP on
-- Run after admin-contract.sql in an isolated database. Only synthetic identities.
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000006');
insert into auth.sessions(id,user_id,created_at) values ('10000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000005',clock_timestamp()),('10000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000006',clock_timestamp());
do $$
begin
 if has_function_privilege('authenticated','public.cms_session_valid(uuid,uuid)','EXECUTE') or has_function_privilege('anon','public.cms_password_prepare(uuid,uuid,text,bigint,uuid)','EXECUTE') or has_schema_privilege('authenticated','cms_private','USAGE') or has_table_privilege('service_role','auth.sessions','SELECT') then raise exception 'Session/credential internals exposed'; end if;
end $$;
set role service_role;
do $$
declare admin uuid:='00000000-0000-0000-0000-000000000005'; new_user uuid:='00000000-0000-0000-0000-000000000006'; admin_session uuid:='10000000-0000-0000-0000-000000000005'; roleid uuid; rev bigint;
begin
 if not public.cms_session_valid(admin,admin_session) or public.cms_session_valid(new_user,admin_session) then raise exception 'Session mismatch'; end if;
 select id into roleid from public.roles where code='editor'; rev:=(public.cms_admin_state(admin)->>'revision')::bigint;
 begin perform public.cms_account_create_profile(admin,new_user,'New test user',array[roleid],rev,gen_random_uuid()); raise exception 'Unknown actor session accepted'; exception when insufficient_privilege then null; end;
 perform public.cms_account_create_profile(admin,new_user,'New test user',array[roleid],rev,admin_session);
 if exists(select 1 from public.cms_permissions(new_user)) or public.cms_session_valid(new_user,'10000000-0000-0000-0000-000000000006') then raise exception 'Temporary account usable before first change'; end if;
end $$;
reset role;
insert into auth.sessions(id,user_id,created_at) values ('20000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000006',clock_timestamp());
set role service_role;
do $$
declare new_user uuid:='00000000-0000-0000-0000-000000000006'; fresh uuid:='20000000-0000-0000-0000-000000000006'; op uuid;
begin
 if not public.cms_session_valid(new_user,fresh) then raise exception 'Fresh session failed'; end if;
 op:=public.cms_password_prepare(new_user,new_user,'self',null,fresh);
 if public.cms_session_valid(new_user,fresh) then raise exception 'Old session stayed valid during password change'; end if;
 begin perform public.cms_password_finish(new_user,new_user,gen_random_uuid(),true); raise exception 'Wrong operation accepted'; exception when serialization_failure then null; end;
 perform public.cms_password_finish(new_user,new_user,op,true);
 if not exists(select 1 from public.cms_permissions(new_user) where code='news.create') or public.cms_session_valid(new_user,fresh) then raise exception 'First change did not invalidate prior session'; end if;
end $$;
reset role;
insert into auth.sessions(id,user_id,created_at) values ('30000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000006',clock_timestamp());
set role service_role;
do $$
declare admin uuid:='00000000-0000-0000-0000-000000000005'; new_user uuid:='00000000-0000-0000-0000-000000000006'; admin_session uuid:='10000000-0000-0000-0000-000000000005'; user_session uuid:='30000000-0000-0000-0000-000000000006'; op uuid; rev bigint;
begin
 if not public.cms_session_valid(new_user,user_session) then raise exception 'New password session failed'; end if;
 rev:=(public.cms_admin_state(admin)->>'revision')::bigint;
 begin perform public.cms_password_prepare(new_user,admin,'reset',rev,user_session); raise exception 'Nonadmin reset accepted'; exception when insufficient_privilege then null; end;
 begin perform public.cms_password_prepare(admin,admin,'reset',rev,admin_session); raise exception 'Admin self reset accepted'; exception when insufficient_privilege then null; end;
 op:=public.cms_password_prepare(admin,new_user,'reset',rev,admin_session);
 if public.cms_session_valid(new_user,user_session) or exists(select 1 from public.cms_permissions(new_user)) then raise exception 'Old account access survived reset'; end if;
 perform public.cms_password_finish(admin,new_user,op,true);
 if exists(select 1 from public.cms_permissions(new_user)) then raise exception 'Password change requirement lost'; end if;
end $$;
reset role;
select 'SQL account and password contract tests passed' as status;
