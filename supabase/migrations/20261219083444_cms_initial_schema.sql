-- Initial CMS schema. Backend-only data access; explicit least-privilege grants.
-- All administrative tables are backend-only; no direct access for browser roles.
begin;
-- Prevent automatic direct grants on future CMS entities created by the migration owner.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '',
 active boolean not null default false,
 must_change_password boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.roles (
 id uuid primary key default gen_random_uuid(),
 code text unique not null check(code ~ '^[a-z][a-z0-9_-]*$'),
 name text not null, description text not null default '', protected boolean not null default false
);
create table public.permissions (
 code text primary key, module text not null, action text not null, unique(module,action)
);
create table public.user_roles (
 user_id uuid references public.profiles(id) on delete cascade,
 role_id uuid references public.roles(id) on delete cascade,
 primary key(user_id,role_id)
);
create table public.role_permissions (
 role_id uuid references public.roles(id) on delete cascade,
 permission_code text references public.permissions(code) on delete cascade,
 primary key(role_id,permission_code)
);
create table public.drafts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id),
 module text not null, object_key text not null,
 content jsonb not null, base_revision text,
 version bigint not null default 1 check(version>0),
 operation text not null default 'update' check(operation in ('create','update','delete')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(owner_id,module,object_key)
);
create table public.media_uploads (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id),
 draft_id uuid references public.drafts(id) on delete set null,
 storage_path text unique not null, filename text not null, mime_type text not null,
 size_bytes bigint not null check(size_bytes>0), status text not null default 'staged' check(status in ('staged','published','deleted')),
 created_at timestamptz not null default now()
);
create table public.import_sessions (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id),
 kind text not null check(kind in ('sports','ranking')),
 data jsonb not null default '{}', confirmed_at timestamptz, created_at timestamptz not null default now()
);
create table public.publication_jobs (
 id uuid primary key default gen_random_uuid(), actor_id uuid not null references public.profiles(id),
 draft_id uuid references public.drafts(id) on delete set null, draft_version bigint not null,
 snapshot jsonb not null, idempotency_key uuid not null,
 state text not null default 'queued' check(state in ('scheduled','queued','validating','committing','committed','deploying','published','failed','conflict','uncertain','cancelled')),
 schedule_at timestamptz, base_revision text, commit_sha text, workflow_run_id bigint,
 error_code text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(actor_id,idempotency_key)
);
create table public.publication_files (
 job_id uuid references public.publication_jobs(id) on delete cascade,
 path text not null, operation text not null check(operation in ('create','update','delete')),
 blob_sha text, primary key(job_id,path)
);
create table public.audit_log (
 id bigint generated always as identity primary key,
 actor_id uuid references public.profiles(id) on delete set null,
 action text not null, module text, object_key text, metadata jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create table public.cms_settings (
 key text primary key, value jsonb not null, updated_at timestamptz not null default now()
);
create index user_roles_role_idx on public.user_roles(role_id);
create index drafts_module_idx on public.drafts(module,object_key);
create index publication_queue_idx on public.publication_jobs(state,schedule_at,created_at);
create index audit_created_idx on public.audit_log(created_at desc);
do $$
declare t text;
begin
 foreach t in array array['profiles','roles','permissions','user_roles','role_permissions','drafts','media_uploads','import_sessions','publication_jobs','publication_files','audit_log','cms_settings'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on table public.%I from public, anon, authenticated, service_role',t);
 execute format('grant select,insert,update,delete on table public.%I to service_role',t);
 end loop;
end $$;
revoke all on sequence public.audit_log_id_seq from public, anon, authenticated, service_role;
grant usage,select on sequence public.audit_log_id_seq to service_role;
revoke update,delete,truncate on public.audit_log from service_role;
-- No authenticated/anon policies intentionally: Edge Functions are the sole access path.
insert into public.permissions(code,module,action)
 select m||'.'||a,m,a from unnest(array['news','galleries','navigation','pages','links','teams','results','tables','schedules','ranking','link-management','media']) m
 cross join unnest(array['read','create','update','delete','publish']) a;
insert into public.permissions(code,module,action) values
 ('users.manage','users','manage'),('roles.manage','roles','manage'),
 ('audit.read','audit','read'),('publications.read','publications','read'),('publications.retry','publications','retry'),('settings.manage','settings','manage');
insert into public.roles(code,name,protected) values
 ('admin','Administrator',true),('web-editor','Webseitenverwalter',false),('editor','Redakteur',false),
 ('sports-editor','Sportdatenverwalter',false),('reader','Leseberechtigter',false);
insert into public.role_permissions(role_id,permission_code)
 select r.id,p.code from public.roles r cross join public.permissions p
 where r.code='admin'
 or (r.code='web-editor' and p.module in ('news','galleries','navigation','pages','links','teams','link-management','media'))
 or (r.code='editor' and p.module in ('news','galleries','links','media') and p.action in ('read','create','update'))
 or (r.code='sports-editor' and p.module in ('teams','results','tables','schedules','ranking'))
 or (r.code='reader' and p.action='read' and p.module not in ('audit','publications'));
insert into public.cms_settings(key,value) values ('production_writes_enabled','false'::jsonb);
-- Storage buckets intentionally private, with no browser policies until upload authorization is implemented.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('draft-media','draft-media',false,15728640,array['image/jpeg','image/png','image/webp','image/gif','application/pdf']),
 ('import-screenshots','import-screenshots',false,15728640,array['image/jpeg','image/png','image/webp']),
 ('previews','previews',false,15728640,array['image/jpeg','image/png','image/webp']);
-- Explicit service-only permission lookup. Security invoker; no elevated RPC exposed to browser.
create function public.cms_permissions(p_user uuid)
returns table(code text) language sql stable security invoker set search_path='' as $$
 select distinct p.code from public.profiles u
 join public.user_roles ur on ur.user_id=u.id join public.role_permissions rp on rp.role_id=ur.role_id
 join public.permissions p on p.code=rp.permission_code
 where u.id=p_user and u.active and not u.must_change_password
$$;
revoke all on function public.cms_permissions(uuid) from public,anon,authenticated;
grant execute on function public.cms_permissions(uuid) to service_role;
-- Server-authoritative module/object mapping. Object keys are logical IDs, never paths.
create function public.cms_valid_object(p_module text,p_key text)
returns boolean language sql immutable security invoker set search_path='' as $$
 select case p_module
 when 'news' then p_key ~ '^news:[a-z0-9][a-z0-9_-]{0,119}$'
 when 'galleries' then p_key='albums:single'
 when 'navigation' then p_key='navigation:single'
 when 'pages' then p_key in ('club:single','training:single','membership:single','sponsors:single','documents:single','newsletter:single','layouts:single','settings:single','legal:single')
      or p_key ~ '^custom_pages:[a-z0-9][a-z0-9_-]{0,119}$'
 when 'links' then p_key='links:single'
 when 'teams' then p_key='teams:single'
 when 'results' then p_key='results:batch'
 when 'tables' then p_key='tables:batch'
 when 'schedules' then p_key='schedules:batch'
 when 'ranking' then p_key='ranking:batch'
 when 'link-management' then p_key='sources:single'
 else false end
$$;
revoke all on function public.cms_valid_object(text,text) from public,anon,authenticated;
grant execute on function public.cms_valid_object(text,text) to service_role;
create function public.cms_list_drafts(p_user uuid)
returns setof public.drafts language sql stable security invoker set search_path='' as $$
 select d.* from public.drafts d
 where exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.read')
 and (d.owner_id=p_user or exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.publish'))
 order by d.updated_at desc limit 200
$$;
revoke all on function public.cms_list_drafts(uuid) from public,anon,authenticated;
grant execute on function public.cms_list_drafts(uuid) to service_role;
create function public.cms_save_draft(p_user uuid,p_module text,p_key text,p_content jsonb,p_operation text,p_base text,p_version bigint)
returns public.drafts language plpgsql security invoker set search_path='' as $$
declare d public.drafts;
begin
 -- Serialize writes per profile; future role administration must acquire same lock.
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found then raise exception 'forbidden' using errcode='42501'; end if;
 if not coalesce(public.cms_valid_object(p_module,p_key),false)
 or p_operation is null or p_operation not in ('create','update','delete')
 or p_content is null or jsonb_typeof(p_content)<>'object'
 or octet_length(p_content::text)>524288 or p_version is null or p_version<0
 or (p_base is not null and p_base !~ '^[a-f0-9]{40}$')
 then raise exception 'invalid draft' using errcode='22023'; end if;
 if not exists(select 1 from public.cms_permissions(p_user) p where p.code=p_module||'.read')
 or not exists(select 1 from public.cms_permissions(p_user) p where p.code=p_module||'.'||p_operation)
 then raise exception 'forbidden' using errcode='42501'; end if;
 if p_version=0 then
 insert into public.drafts(owner_id,module,object_key,content,operation,base_revision)
 values(p_user,p_module,p_key,p_content,p_operation,p_base)
 on conflict(owner_id,module,object_key) do nothing returning * into d;
 else
 update public.drafts set content=p_content,operation=p_operation,base_revision=p_base,version=version+1,updated_at=now()
 where owner_id=p_user and module=p_module and object_key=p_key and version=p_version returning * into d;
 end if;
 if d.id is null then raise exception 'version conflict' using errcode='40001'; end if;
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'draft.save',p_module,p_key,jsonb_build_object('version',d.version,'operation',p_operation));
 return d;
end $$;
revoke all on function public.cms_save_draft(uuid,text,text,jsonb,text,text,bigint) from public,anon,authenticated;
grant execute on function public.cms_save_draft(uuid,text,text,jsonb,text,text,bigint) to service_role;
create function public.cms_discard_draft(p_user uuid,p_id uuid,p_version bigint)
returns boolean language plpgsql security invoker set search_path='' as $$
declare d public.drafts;
begin
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found then raise exception 'forbidden' using errcode='42501'; end if;
 select * into d from public.drafts where id=p_id and owner_id=p_user for update;
 if not found or not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.read')
 or not exists(select 1 from public.cms_permissions(p_user) p where p.code=d.module||'.'||d.operation)
 then raise exception 'forbidden' using errcode='42501'; end if;
 if d.version is distinct from p_version then raise exception 'version conflict' using errcode='40001'; end if;
 delete from public.drafts where id=d.id;
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'draft.discard',d.module,d.object_key,jsonb_build_object('version',d.version));
 return true;
end $$;
revoke all on function public.cms_discard_draft(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.cms_discard_draft(uuid,uuid,bigint) to service_role;

commit;
