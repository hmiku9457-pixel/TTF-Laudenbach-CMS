begin;
insert into public.permissions(code,module,action)
select module||'.publish_others',module,'publish_others' from public.permissions where action='publish'
on conflict do nothing;
insert into public.role_permissions(role_id,permission_code)
select r.id,p.code from public.roles r cross join public.permissions p where r.code='admin' and p.action='publish_others' on conflict do nothing;
create or replace function public.cms_list_drafts(p_user uuid)
returns setof public.drafts language sql stable security invoker set search_path='' as $$
 select d.* from public.drafts d
 where exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.read')
 and (d.owner_id=p_user or (exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish')
 and exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish_others')))
 order by d.updated_at desc limit 200
$$;
-- Snapshot versions and authorize all drafts together. Only one unresolved commit can exist.
create unique index cms_publication_single_writer on public.publication_jobs ((true)) where state in ('committing','uncertain');
create function public.cms_begin_publication(p_user uuid,p_items jsonb,p_head text,p_idempotency uuid)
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
  if not found or d.version is distinct from (item->>'version')::bigint then raise exception 'version conflict' using errcode='40001'; end if;
  if not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.read')
  or not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish')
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
create function public.cms_finish_publication(p_job uuid,p_state text,p_commit text,p_error text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.publication_jobs; item jsonb;
begin
 if p_state not in ('committed','failed','conflict','uncertain') or (p_commit is not null and p_commit !~ '^[a-f0-9]{40}$') or (p_state='committed' and p_commit is null) then raise exception 'invalid state'; end if;
 update public.publication_jobs set state=p_state,commit_sha=p_commit,error_code=p_error,updated_at=now() where id=p_job and state='committing' returning * into j;
 if not found then return false; end if;
 if p_state='committed' then
 for item in select value from jsonb_array_elements(j.snapshot) loop
 delete from public.drafts where id=(item->>'id')::uuid and version=(item->>'version')::bigint;
 end loop;
 end if;
 insert into public.audit_log(actor_id,action,metadata) values(j.actor_id,'publication.'||p_state,jsonb_build_object('job',j.id,'commit',p_commit));
 return true;
end $$;
revoke all on function public.cms_begin_publication(uuid,jsonb,text,uuid),public.cms_finish_publication(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.cms_begin_publication(uuid,jsonb,text,uuid),public.cms_finish_publication(uuid,text,text,text) to service_role;
-- Do not allow overwriting a draft's original revision. Resolve by reviewing and recreating.
create function public.cms_preserve_draft_revision() returns trigger language plpgsql set search_path='' as $$
begin
 if NEW.base_revision is distinct from OLD.base_revision then raise exception 'version conflict' using errcode='40001'; end if;
 return NEW;
end $$;
create trigger cms_draft_revision_guard before update on public.drafts for each row execute function public.cms_preserve_draft_revision();
revoke all on function public.cms_preserve_draft_revision() from public,anon,authenticated;
commit;
