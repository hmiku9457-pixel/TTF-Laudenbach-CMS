-- Add covering indexes for foreign keys flagged by Supabase's performance advisor.
create index audit_log_actor_idx on public.audit_log(actor_id);
create index import_sessions_owner_idx on public.import_sessions(owner_id);
create index media_uploads_draft_idx on public.media_uploads(draft_id);
create index media_uploads_owner_idx on public.media_uploads(owner_id);
create index publication_jobs_draft_idx on public.publication_jobs(draft_id);
create index role_permissions_permission_idx on public.role_permissions(permission_code);
