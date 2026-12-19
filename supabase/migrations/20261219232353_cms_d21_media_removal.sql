-- Package D.2.1: separate reversible deletion requests from irreversible Storage deletion.
alter table public.media_uploads add column purged_at timestamptz;
create table public.media_deletion_marks (
 owner_id uuid not null references public.profiles(id),
 public_ref text not null check(length(public_ref)<=500 and public_ref ~ '^/(assets/images/|pages/dokumente/)' and public_ref !~ '(^|/)\.\.?(/|$)'),
 source_blob_sha text not null check(source_blob_sha ~ '^[a-f0-9]{40}$'),
 created_at timestamptz not null default now(),
 primary key(owner_id,public_ref)
);
alter table public.media_deletion_marks enable row level security;
revoke all on public.media_deletion_marks from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.media_deletion_marks to service_role;
create index media_deletion_marks_ref_idx on public.media_deletion_marks(public_ref);

-- Lock media rows during draft saves, so concurrent removal cannot leave a saved
-- draft pointing at a deleted object. The initial cms_save_draft profile lock
-- and removal RPC use the same order: profile, then media.
create function public.cms_draft_media_guard()
returns trigger language plpgsql security invoker set search_path='' as $$
declare mid uuid;
begin
 if new.operation='delete' then return new; end if;
 for mid in select distinct lower(r[1])::uuid from regexp_matches(new.content::text,'cms-media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-z-])','gi') as m(r) order by 1
 loop
  perform 1 from public.media_uploads where id=mid and owner_id=new.owner_id and status='staged' for share;
  if not found then raise exception 'private media unavailable' using errcode='23503'; end if;
 end loop;
 return new;
end $$;
revoke all on function public.cms_draft_media_guard() from public,anon,authenticated;
grant execute on function public.cms_draft_media_guard() to service_role;
create trigger cms_draft_media_guard before insert or update of content,owner_id,operation on public.drafts for each row execute function public.cms_draft_media_guard();

-- Reservation is atomic with checking all persisted draft references. Storage is
-- then removed via the Storage API, never via SQL against storage.objects.
create function public.cms_prepare_media_removal(p_user uuid,p_media uuid)
returns table(storage_path text,already_purged boolean) language plpgsql security invoker set search_path='' as $$
declare m public.media_uploads;
begin
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found or not exists(select 1 from public.cms_permissions(p_user) where code='media.read')
 or not exists(select 1 from public.cms_permissions(p_user) where code in ('media.create','media.delete'))
 then raise exception 'forbidden' using errcode='42501'; end if;
 select * into m from public.media_uploads where id=p_media and owner_id=p_user for update;
 if not found or m.status not in ('staged','deleted') then raise exception 'forbidden' using errcode='42501'; end if;
 if m.storage_path not like p_user::text||'/'||p_media::text||'.%' then raise exception 'invalid path' using errcode='22023'; end if;
 if m.status='staged' then
  if exists(select 1 from public.drafts d where d.operation<>'delete' and strpos(lower(d.content::text),'cms-media:'||p_media::text)>0)
  then raise exception 'media referenced' using errcode='23503'; end if;
  update public.media_uploads set status='deleted' where id=p_media;
  insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,'media.remove_requested','media',p_media::text,jsonb_build_object('private',true));
 end if;
 return query select m.storage_path,m.purged_at is not null;
end $$;
revoke all on function public.cms_prepare_media_removal(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cms_prepare_media_removal(uuid,uuid) to service_role;

create function public.cms_mark_media_deletion(p_user uuid,p_ref text,p_sha text,p_mark boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.profiles where id=p_user and active and not must_change_password for update;
 if not found or not exists(select 1 from public.cms_permissions(p_user) where code='media.read')
 or not exists(select 1 from public.cms_permissions(p_user) where code='media.delete')
 then raise exception 'forbidden' using errcode='42501'; end if;
 if p_ref is null or length(p_ref)>500 or p_ref !~ '^/(assets/images/|pages/dokumente/)' or p_ref ~ '(^|/)\.\.?(/|$)' or p_mark is null
 or (p_mark and (p_sha is null or p_sha !~ '^[a-f0-9]{40}$'))
 then raise exception 'invalid media' using errcode='22023'; end if;
 if p_mark then
  insert into public.media_deletion_marks(owner_id,public_ref,source_blob_sha) values(p_user,p_ref,p_sha)
  on conflict(owner_id,public_ref) do update set source_blob_sha=excluded.source_blob_sha,created_at=now();
 else
  delete from public.media_deletion_marks where owner_id=p_user and public_ref=p_ref;
 end if;
 insert into public.audit_log(actor_id,action,module,object_key,metadata) values(p_user,case when p_mark then 'media.deletion_marked' else 'media.deletion_unmarked' end,'media',p_ref,jsonb_build_object('private',false));
end $$;
revoke all on function public.cms_mark_media_deletion(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.cms_mark_media_deletion(uuid,text,text,boolean) to service_role;
