\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000411'),('00000000-0000-0000-0000-000000000412');
insert into public.profiles(id,display_name,active) values ('00000000-0000-0000-0000-000000000411','D4 Autor',true),('00000000-0000-0000-0000-000000000412','D4 Reviewer',true);
insert into public.roles(code,name) values ('d4-author','D4 Author'),('d4-reviewer','D4 Reviewer');
insert into public.user_roles select '00000000-0000-0000-0000-000000000411'::uuid,id from public.roles where code='d4-author' union all select '00000000-0000-0000-0000-000000000412'::uuid,id from public.roles where code='d4-reviewer';
insert into public.role_permissions select r.id,p.code from public.roles r cross join public.permissions p where r.code in ('d4-author','d4-reviewer') and p.code in ('media.read','media.create','media.delete','news.read','news.create','news.update','news.publish','news.publish_self','news.publish_others');
update public.cms_settings set value='true'::jsonb where key='production_writes_enabled';
do $$begin
 if has_table_privilege('authenticated','public.media_deletion_jobs','select') or has_function_privilege('authenticated','public.cms_begin_media_deletion(uuid,uuid,text,text,text,text,uuid)','execute') or has_function_privilege('anon','public.cms_publication_media_guard()','execute') then raise exception 'Direct media publication access';end if;
end$$;
set local role service_role;
do $$
declare u uuid:='00000000-0000-0000-0000-000000000411'; reviewer uuid:='00000000-0000-0000-0000-000000000412';mid uuid:='00000000-0000-0000-0000-000000000413';d public.drafts;d2 public.drafts;job uuid;ref text:='/assets/images/gallery/d4-contract-test.jpg';sh text:=repeat('a',40);items jsonb;
begin
 insert into public.media_uploads(id,owner_id,storage_path,filename,mime_type,size_bytes) values(mid,u,u::text||'/'||mid::text||'.jpg','d4-test.jpg','image/jpeg',3);
 d:=public.cms_save_draft(u,'news','news:d4-first',jsonb_build_object('image','cms-media:'||mid),'create',null,0);
 d2:=public.cms_save_draft(u,'news','news:d4-second',jsonb_build_object('image','cms-media:'||mid),'create',null,0);
 d:=public.cms_set_draft_readiness(u,d.id,d.version,true);
 items:=jsonb_build_array(jsonb_build_object('id',d.id,'version',d.version));
 begin perform public.cms_begin_publication(reviewer,items,sh,gen_random_uuid());raise exception 'Media released without permission';exception when insufficient_privilege then null;end;
 insert into public.role_permissions select r.id,p.code from public.roles r cross join public.permissions p where r.code='d4-reviewer' and p.code in ('media.publish','media.publish_others');
 job:=public.cms_begin_publication(reviewer,items,sh,gen_random_uuid());
 perform public.cms_finish_publication(job,'committed',repeat('b',40),null);
 if (select status from public.media_uploads where id=mid)<>'staged' then raise exception 'Upload retired while still in second draft';end if;
 d2:=public.cms_set_draft_readiness(u,d2.id,d2.version,true);
 job:=public.cms_begin_publication(reviewer,jsonb_build_array(jsonb_build_object('id',d2.id,'version',d2.version)),sh,gen_random_uuid());
 -- Simulates author discarding the draft after beginning the release.
 delete from public.drafts where id=d2.id;
 begin perform public.cms_prepare_media_removal(u,mid);raise exception 'Upload removed during publication';exception when foreign_key_violation then null;end;
 perform public.cms_finish_publication(job,'committed',repeat('c',40),null);
 if (select status from public.media_uploads where id=mid)<>'published' then raise exception 'Committed upload was not retired';end if;
 perform public.cms_mark_media_deletion(u,ref,sh,true);
 begin perform public.cms_begin_media_deletion(u,u,ref,ref,sh,sh,gen_random_uuid());raise exception 'Author bypassed media self release';exception when insufficient_privilege then null;end;
 d:=public.cms_save_draft(u,'news','news:d4-reference',jsonb_build_object('image',ref),'create',null,0);
 begin perform public.cms_begin_media_deletion(reviewer,u,ref,ref,sh,sh,gen_random_uuid());raise exception 'Referenced media deletion accepted';exception when foreign_key_violation then null;end;
 delete from public.drafts where id=d.id;
 job:=public.cms_begin_media_deletion(reviewer,u,ref,ref,sh,sh,gen_random_uuid());
 begin perform public.cms_save_draft(u,'news','news:d4-reference',jsonb_build_object('image',ref),'create',null,0);raise exception 'Draft uses reserved deletion';exception when foreign_key_violation then null;end;
 perform public.cms_finish_publication(job,'failed',null,'test');
 if not exists(select 1 from public.media_deletion_marks where owner_id=u and public_ref=ref) then raise exception 'Failed deletion lost mark';end if;
 d:=public.cms_save_draft(u,'news','news:d4-reference',jsonb_build_object('image',ref),'create',null,0);delete from public.drafts where id=d.id;
 job:=public.cms_begin_media_deletion(reviewer,u,ref,ref,sh,sh,gen_random_uuid());
 perform public.cms_finish_publication(job,'committed',repeat('d',40),null);
 if exists(select 1 from public.media_deletion_marks where public_ref=ref) then raise exception 'Confirmed mark not cleared';end if;
 begin perform public.cms_save_draft(u,'news','news:d4-reference',jsonb_build_object('image',ref),'create',null,0);raise exception 'Deleted public media reused';exception when foreign_key_violation then null;end;
end$$;
reset role;
rollback;
select 'Paket D.4 SQL contract passed' as status;
