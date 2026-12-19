begin;
alter table public.drafts add column ready_for_publication boolean not null default false;
-- Existing drafts remain private and in progress, not implicitly approved.
create function public.cms_reset_readiness() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.content is distinct from old.content or new.operation is distinct from old.operation then
  new.ready_for_publication:=false;
 end if;
 return new;
end $$;
create trigger cms_draft_reset_readiness before update on public.drafts for each row execute function public.cms_reset_readiness();
revoke all on function public.cms_reset_readiness() from public,anon,authenticated;
create function public.cms_set_draft_readiness(p_user uuid,p_id uuid,p_version bigint,p_ready boolean)
returns public.drafts language plpgsql security invoker set search_path='' as $$
declare d public.drafts;
begin
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found then raise exception 'forbidden' using errcode='42501'; end if;
 select * into d from public.drafts where id=p_id and owner_id=p_user for update;
 if not found or not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.read') or not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.'||d.operation) then raise exception 'forbidden' using errcode='42501'; end if;
 if d.version is distinct from p_version then raise exception 'version conflict' using errcode='40001'; end if;
 if p_ready is null then raise exception 'invalid state' using errcode='22023'; end if;
 if d.ready_for_publication=p_ready then return d; end if;
 update public.drafts set ready_for_publication=p_ready,version=version+1,updated_at=now() where id=d.id returning * into d;
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'draft.readiness',d.module,d.object_key,jsonb_build_object('ready',p_ready,'version',d.version));
 return d;
end $$;
revoke all on function public.cms_set_draft_readiness(uuid,uuid,bigint,boolean) from public,anon,authenticated;
grant execute on function public.cms_set_draft_readiness(uuid,uuid,bigint,boolean) to service_role;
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
commit;
