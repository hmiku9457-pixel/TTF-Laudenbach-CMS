-- Isolated PostgreSQL contract test only, not a Supabase migration.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create schema storage;
create table storage.buckets(id text primary key,name text not null,public boolean not null,file_size_limit bigint,allowed_mime_types text[]);
-- Simulated Auth session registry (only the owner can read it directly).
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),created_at timestamptz not null default now());
