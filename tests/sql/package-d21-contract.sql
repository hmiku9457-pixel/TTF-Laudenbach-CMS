\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values ('00000000-0000-0000-0000-000000000211'),('00000000-0000-0000-0000-000000000212');
insert into public.profiles(id,display_name,active) values ('00000000-0000-0000-0000-000000000211','D21 Autor',true),('00000000-0000-0000-0000-000000000212','D21 Fremd',true);
insert into public.roles(code,name) values ('d21-author','D21 Author'),('d21-other','D21 Other');
insert into public.user_roles select '00000000-0000-0000-0000-000000000211'::uuid,id from public.roles where code='d21-author' union all select '00000000-0000-0000-0000-000000000212'::uuid,id from public.roles where code='d21-other';
insert into public.role_permissions select r.id,p.code from public.roles r cross join public.permissions p where r.code in ('d21-author','d21-other') and p.code in ('media.read','media.create','media.delete','news.read','news.create','news.update');
do $$begin
 if has_table_privilege('authenticated','public.media_deletion_marks','select') or has_function_privilege('authenticated','public.cms_prepare_media_removal(uuid,uuid)','execute') or has_function_privilege('anon','public.cms_mark_media_deletion(uuid,text,text,boolean)','execute') then raise exception 'Direct media access';end if;
end$$;
set local role service_role;
do $$
declare u uuid:='00000000-0000-0000-0000-000000000211';other uuid:='00000000-0000-0000-0000-000000000212';mid uuid:='00000000-0000-0000-0000-000000000213';d public.drafts;ref text:='/assets/images/gallery/test.jpg';sha text:=repeat('a',40);
begin
 insert into public.media_uploads(id,owner_id,storage_path,filename,mime_type,size_bytes) values(mid,u,u::text||'/'||mid::text||'.jpg','test.jpg','image/jpeg',1);
 begin perform public.cms_prepare_media_removal(other,mid);raise exception 'Foreign removal allowed';exception when insufficient_privilege then null;end;
 begin perform public.cms_save_draft(other,'news','news:d21-other',jsonb_build_object('image','cms-media:'||mid),'create',null,0);raise exception 'Foreign media reference allowed';exception when foreign_key_violation then null;end;
 d:=public.cms_save_draft(u,'news','news:d21-own',jsonb_build_object('image','cms-media:'||mid),'create',null,0);
 begin perform public.cms_prepare_media_removal(u,mid);raise exception 'Referenced media removed';exception when foreign_key_violation then null;end;
 if (select status from public.media_uploads where id=mid)<>'staged' then raise exception 'Blocked removal changed status';end if;
 d:=public.cms_save_draft(u,'news','news:d21-own','{"title":"Test"}','create',null,d.version);
 perform public.cms_prepare_media_removal(u,mid);
 if (select status from public.media_uploads where id=mid)<>'deleted' then raise exception 'Removal not reserved';end if;
 begin perform public.cms_save_draft(u,'news','news:d21-own',jsonb_build_object('image','cms-media:'||mid),'create',null,d.version);raise exception 'Deleted reference saved';exception when foreign_key_violation then null;end;
 perform public.cms_prepare_media_removal(u,mid);
 perform public.cms_mark_media_deletion(u,ref,sha,true);
 if not exists(select 1 from public.media_deletion_marks where owner_id=u and public_ref=ref and source_blob_sha=sha) then raise exception 'Mark absent';end if;
 perform public.cms_mark_media_deletion(other,ref,null,false);
 if not exists(select 1 from public.media_deletion_marks where owner_id=u and public_ref=ref) then raise exception 'Foreign mark removed';end if;
 perform public.cms_mark_media_deletion(u,ref,null,false);
 if exists(select 1 from public.media_deletion_marks where owner_id=u and public_ref=ref) then raise exception 'Mark not removed';end if;
end$$;
reset role;
rollback;
select 'Paket D.2.1 SQL contract passed' as status;
