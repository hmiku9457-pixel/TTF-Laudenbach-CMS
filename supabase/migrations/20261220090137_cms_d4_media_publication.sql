begin;
-- Keep deletion reservations in the same single-writer job system as ordinary publications.
create table public.media_deletion_jobs(
 job_id uuid primary key references public.publication_jobs(id) on delete cascade,
 mark_owner uuid not null references public.profiles(id),
 public_ref text not null check(length(public_ref)<=500 and public_ref ~ '^/(assets/images/|pages/dokumente/)' and public_ref !~ '(^|/)\.\.?(/|$)'),
 encoded_ref text not null check(length(encoded_ref)<=1500),
 source_blob_sha text not null check(source_blob_sha ~ '^[a-f0-9]{40}$')
);
alter table public.media_deletion_jobs enable row level security;
revoke all on public.media_deletion_jobs from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.media_deletion_jobs to service_role;
create index media_deletion_jobs_ref_idx on public.media_deletion_jobs(public_ref);
create index media_deletion_jobs_owner_idx on public.media_deletion_jobs(mark_owner);

-- Match canonical and URL-encoded paths as well as relative filenames, conservatively.
create function public.cms_media_reference_matches(p_content jsonb,p_ref text,p_encoded text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select strpos(lower(p_content::text),lower(p_ref))>0
 or strpos(lower(p_content::text),lower(p_encoded))>0
 or strpos(lower(p_content::text),lower(regexp_replace(p_ref,'^.*/','')))>0
 or strpos(lower(p_content::text),lower(regexp_replace(p_encoded,'^.*/','')))>0
 or (p_ref ~ '/cms/[0-9a-f-]{36}-' and strpos(lower(p_content::text),'cms-media:'||substring(p_ref from '/cms/([0-9a-f-]{36})-'))>0)
$$;
revoke all on function public.cms_media_reference_matches(jsonb,text,text) from public,anon,authenticated;
grant execute on function public.cms_media_reference_matches(jsonb,text,text) to service_role;

-- Serialize draft references and deletion reservations. Failed/conflicted jobs do not reserve paths.
create function public.cms_public_media_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.operation='delete' then return new; end if;
 perform pg_catalog.pg_advisory_xact_lock(197872322);
 if exists(select 1 from public.media_deletion_jobs m join public.publication_jobs j on j.id=m.job_id
  where j.state in ('committing','uncertain','committed','deploying','published') and public.cms_media_reference_matches(new.content,m.public_ref,m.encoded_ref))
 then raise exception 'public media deleted or reserved' using errcode='23503'; end if;
 return new;
end $$;
revoke all on function public.cms_public_media_guard() from public,anon,authenticated;
grant execute on function public.cms_public_media_guard() to service_role;
create trigger cms_public_media_guard before insert or update of content,owner_id,operation on public.drafts for each row execute function public.cms_public_media_guard();

-- Mark ownership and revision are verified under lock. A new job is only reserved
-- after the Edge Function has completed its GitHub usage and revision checks.
create function public.cms_begin_media_deletion(p_user uuid,p_owner uuid,p_ref text,p_encoded text,p_sha text,p_head text,p_idempotency uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare job uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(197872321);
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found or not exists(select 1 from public.cms_settings where key='production_writes_enabled' and value='true'::jsonb)
 or not exists(select 1 from public.cms_permissions(p_user) where code='media.read')
 or not exists(select 1 from public.cms_permissions(p_user) where code='media.delete')
 or not exists(select 1 from public.cms_permissions(p_user) where code='media.publish')
 or not exists(select 1 from public.cms_permissions(p_user) where code=case when p_user=p_owner then 'media.publish_self' else 'media.publish_others' end)
 then raise exception 'forbidden' using errcode='42501';end if;
 if p_ref is null or p_encoded is null or length(p_encoded)>1500 or p_sha !~ '^[a-f0-9]{40}$' or p_head !~ '^[a-f0-9]{40}$' or p_idempotency is null then raise exception 'invalid request' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(197872322);
 if exists(select 1 from public.publication_jobs where state in ('committing','uncertain')) then raise exception 'publication pending reconciliation' using errcode='40001'; end if;
 if exists(select 1 from public.publication_jobs where actor_id=p_user and idempotency_key=p_idempotency) then raise exception 'duplicate publication' using errcode='40001';end if;
 perform 1 from public.media_deletion_marks where owner_id=p_owner and public_ref=p_ref and source_blob_sha=p_sha for update;
 if not found then raise exception 'media mark changed' using errcode='40001';end if;
 if exists(select 1 from public.drafts d where d.operation<>'delete' and public.cms_media_reference_matches(d.content,p_ref,p_encoded)) then raise exception 'media referenced' using errcode='23503';end if;
 insert into public.publication_jobs(actor_id,draft_version,snapshot,idempotency_key,state,base_revision) values(p_user,0,'[]'::jsonb,p_idempotency,'committing',p_head) returning id into job;
 insert into public.media_deletion_jobs(job_id,mark_owner,public_ref,encoded_ref,source_blob_sha) values(job,p_owner,p_ref,p_encoded,p_sha);
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'media.deletion_release','media',p_ref,jsonb_build_object('job',job,'markOwner',p_owner,'sourceBlob',p_sha));
 return job;
end $$;
revoke all on function public.cms_begin_media_deletion(uuid,uuid,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.cms_begin_media_deletion(uuid,uuid,text,text,text,text,uuid) to service_role;

-- Stop private removal even if a draft was discarded after its publication snapshot.
create or replace function public.cms_prepare_media_removal(p_user uuid,p_media uuid)
returns table(storage_path text,already_purged boolean) language plpgsql security invoker set search_path='' as $$
declare m public.media_uploads;
begin
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found or not exists(select 1 from public.cms_permissions(p_user) where code='media.read')
 or not exists(select 1 from public.cms_permissions(p_user) where code in ('media.create','media.delete')) then raise exception 'forbidden' using errcode='42501'; end if;
 select * into m from public.media_uploads where id=p_media and owner_id=p_user for update;
 if not found or m.status not in ('staged','deleted') then raise exception 'forbidden' using errcode='42501'; end if;
 if m.storage_path not like p_user::text||'/'||p_media::text||'.%' then raise exception 'invalid path' using errcode='22023'; end if;
 if m.status='staged' then
  if exists(select 1 from public.drafts d where d.operation<>'delete' and strpos(lower(d.content::text),'cms-media:'||p_media::text)>0)
  or exists(select 1 from public.publication_jobs j where j.state in ('committing','uncertain') and strpos(lower(j.snapshot::text),'cms-media:'||p_media::text)>0)
  then raise exception 'media referenced' using errcode='23503'; end if;
  update public.media_uploads set status='deleted' where id=p_media;
  insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'media.remove_requested','media',p_media::text,jsonb_build_object('private',true));
 end if;
 return query select m.storage_path,m.purged_at is not null;
end $$;

-- Recheck media permission and upload ownership when a draft is actually reserved.
-- This is a separate transaction guard on the job snapshot; no trust in UI checks.
create function public.cms_publication_media_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare item jsonb; mid uuid; owner uuid;
begin
 for item in select value from jsonb_array_elements(new.snapshot) loop
  if item->>'operation'='delete' then continue;end if;
  owner:=(item->>'owner_id')::uuid;
  for mid in select distinct lower(r[1])::uuid from regexp_matches((item->'content')::text,'cms-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-z-])','gi') as m(r) order by 1 loop
   if not exists(select 1 from public.cms_permissions(new.actor_id) where code='media.read')
   or not exists(select 1 from public.cms_permissions(new.actor_id) where code='media.publish')
   or not exists(select 1 from public.cms_permissions(new.actor_id) where code=case when owner=new.actor_id then 'media.publish_self' else 'media.publish_others' end)
   then raise exception 'media release forbidden' using errcode='42501';end if;
   perform 1 from public.media_uploads where id=mid and owner_id=owner and status='staged' for share;
   if not found then raise exception 'private media unavailable' using errcode='23503';end if;
  end loop;
 end loop;
 return new;
end $$;
revoke all on function public.cms_publication_media_guard() from public,anon,authenticated;
grant execute on function public.cms_publication_media_guard() to service_role;
create trigger cms_publication_media_guard before insert on public.publication_jobs for each row execute function public.cms_publication_media_guard();

-- Only after the Git ref is confirmed do we retire unused upload rows or clear marks.
-- A still-referenced upload is kept for another draft (reused by identical Git blob).
create or replace function public.cms_finish_publication(p_job uuid,p_state text,p_commit text,p_error text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.publication_jobs;item jsonb;mid uuid;m public.media_deletion_jobs;
begin
 if p_state not in ('committed','failed','conflict','uncertain') or (p_commit is not null and p_commit !~ '^[a-f0-9]{40}$') or (p_state='committed' and p_commit is null) then raise exception 'invalid state'; end if;
 perform pg_catalog.pg_advisory_xact_lock(197872321);
 update public.publication_jobs set state=p_state,commit_sha=p_commit,error_code=p_error,updated_at=now() where id=p_job and state='committing' returning * into j;
 if not found then return false; end if;
 if p_state='committed' then
  for item in select value from jsonb_array_elements(j.snapshot) loop
   delete from public.drafts where id=(item->>'id')::uuid and version=(item->>'version')::bigint;
  end loop;
  for mid in select distinct lower(r[1])::uuid from jsonb_array_elements(j.snapshot) as s(snap), lateral regexp_matches((s.snap->'content')::text,'cms-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-z-])','gi') as rr(r) where s.snap->>'operation'<>'delete' order by 1 loop
   perform 1 from public.media_uploads where id=mid and status='staged' for update;
   if not found then continue;end if;
   if not exists(select 1 from public.drafts d where d.operation<>'delete' and strpos(lower(d.content::text),'cms-media:'||mid::text)>0) then
    update public.media_uploads set status='published' where id=mid and status='staged';
    insert into public.audit_log(actor_id,action,module,object_key,metadata) values(j.actor_id,'media.published','media',mid::text,jsonb_build_object('job',j.id,'commit',p_commit));
   end if;
  end loop;
  select * into m from public.media_deletion_jobs where job_id=j.id;
  if found then
   delete from public.media_deletion_marks where public_ref=m.public_ref and source_blob_sha=m.source_blob_sha;
   insert into public.audit_log(actor_id,action,module,object_key,metadata) values(j.actor_id,'media.deleted','media',m.public_ref,jsonb_build_object('job',j.id,'commit',p_commit));
  end if;
 end if;
 insert into public.audit_log(actor_id,action,metadata) values(j.actor_id,'publication.'||p_state,jsonb_build_object('job',j.id,'commit',p_commit));
 return true;
end $$;
commit;
