-- Isolated test DB only. Never enable the publication gate in the live project.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000101'),('00000000-0000-0000-0000-000000000102'),('00000000-0000-0000-0000-000000000103');
insert into public.profiles(id,display_name,active) values ('00000000-0000-0000-0000-000000000101','Autor',true),('00000000-0000-0000-0000-000000000102','Prüfer',true),('00000000-0000-0000-0000-000000000103','Audit',true);
insert into public.roles(code,name) values ('f-author','F Author'),('f-reviewer','F Reviewer'),('f-auditor','F Auditor');
insert into public.user_roles select '00000000-0000-0000-0000-000000000101'::uuid,id from public.roles where code='f-author' union all select '00000000-0000-0000-0000-000000000102'::uuid,id from public.roles where code='f-reviewer' union all select '00000000-0000-0000-0000-000000000103'::uuid,id from public.roles where code='f-auditor';
insert into public.role_permissions select r.id,p.code from public.roles r cross join public.permissions p where (r.code='f-author' and p.code in ('news.read','news.create','news.publish','results.read','results.update')) or (r.code='f-reviewer' and p.code in ('news.read','news.publish','news.publish_others')) or (r.code='f-auditor' and p.code='audit.read');
do $$begin
 if has_function_privilege('authenticated','public.cms_audit_page(uuid,bigint,text)','EXECUTE') or has_function_privilege('anon','public.cms_mark_publication_live(text)','EXECUTE') or has_function_privilege('authenticated','public.cms_save_import_draft(uuid,text,text,jsonb,text,text,bigint)','EXECUTE') then raise exception 'Direct service RPC access';end if;
end$$;
set local role service_role;
do $$
declare author uuid:='00000000-0000-0000-0000-000000000101'; reviewer uuid:='00000000-0000-0000-0000-000000000102'; auditor uuid:='00000000-0000-0000-0000-000000000103'; d public.drafts; d2 public.drafts; job uuid; items jsonb; page jsonb; head text:=repeat('a',40); deployed text:=repeat('b',40);
begin
 begin perform public.cms_audit_page(author,null,'all');raise exception 'Unauthorized audit';exception when insufficient_privilege then null;end;
 d:=public.cms_save_draft(author,'news','news:f-test','{"title":"Test"}','create',null,0);
 d:=public.cms_set_draft_readiness(author,d.id,1,true);
 d2:=public.cms_save_draft(author,'news','news:f-test2','{"title":"Test2"}','create',null,0);
 d2:=public.cms_set_draft_readiness(author,d2.id,1,true);
 items:=jsonb_build_array(jsonb_build_object('id',d.id,'version',d.version),jsonb_build_object('id',d2.id,'version',d2.version));
 begin perform public.cms_begin_publication(reviewer,items,head,gen_random_uuid());raise exception 'Gate bypass';exception when insufficient_privilege then null;end;
 update public.cms_settings set value='true'::jsonb where key='production_writes_enabled';
 begin perform public.cms_begin_publication(author,items,head,gen_random_uuid());raise exception 'Four-eyes bypass';exception when insufficient_privilege then null;end;
 begin perform public.cms_begin_publication(reviewer,jsonb_build_array(jsonb_build_object('id',d.id,'version',1)),head,gen_random_uuid());raise exception 'Stale publication allowed';exception when serialization_failure then null;end;
 job:=public.cms_begin_publication(reviewer,items,head,gen_random_uuid());
 if not public.cms_finish_publication(job,'committed',deployed,null) then raise exception 'Commit missing';end if;
 if public.cms_mark_publication_live(head)<>0 then raise exception 'Wrong live revision confirmed';end if;
 if public.cms_mark_publication_live(deployed)<>1 or public.cms_mark_publication_live(deployed)<>0 then raise exception 'Live proof not idempotent';end if;
 if (select state from public.publication_jobs where id=job)<>'published' then raise exception 'Not published';end if;
 page:=public.cms_audit_page(auditor,null,'publication');
 if not exists(select 1 from jsonb_array_elements(page) p where p->>'action'='publication.published' and p->>'actor_name'='Prüfer' and jsonb_array_length(p->'objects')=2 and p->'objects'->0->>'author'='Autor') then raise exception 'Missing metadata-only publication audit';end if;
 if page::text like '%"content"%' then raise exception 'Draft snapshot escaped';end if;
 d:=public.cms_save_import_draft(author,'results','results:batch','{"changes":[]}', 'update',head,0);
 page:=public.cms_audit_page(auditor,null,'import');
 if not exists(select 1 from jsonb_array_elements(page) p where p->>'action'='import.reviewed' and p->'metadata'->>'source'='screenshot-text') then raise exception 'Import audit missing';end if;
 begin perform public.cms_save_import_draft(author,'results','results:batch','{}','update',head,0);raise exception 'Stale import saved';exception when serialization_failure then null;end;
 if (select count(*) from public.audit_log where actor_id=author and action='import.reviewed')<>1 then raise exception 'Failed import audit recorded';end if;
end $$;
reset role;
rollback;
select 'Paket F SQL contract passed' as status;
