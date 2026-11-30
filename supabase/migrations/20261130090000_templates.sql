-- Invitation templates added by the team (admin area), beside the standard ones built into the app.
--
-- An admin uploads a PDF or an image; once published, every visitor (signed in or not) can
-- start an invitation from it. Admins are listed in public.admins, which only the service
-- role can change (scripts/make-admin.mjs): nobody can make themselves admin from the app.

-- ------------------------------------------------------------------ admins

create table public.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- No policies: signed-in users cannot read or change it. They ask through is_admin().
grant select, insert, update, delete on public.admins to service_role;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- For the app to know whether to show the admin area.
create function public.is_admin() returns boolean
language sql stable security invoker set search_path = '' as $$
  select coalesce((select private.is_admin()), false);
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ------------------------------------------------------------------ templates

create table public.templates (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  category     text not null default 'casamento'
               check (category in ('casamento', 'aniversario', 'batizado', 'corporativo', 'outro')),
  -- Objects in the `templates` bucket: {id}/design.{pdf|png|jpg} and {id}/thumb.png
  storage_path text not null check (char_length(storage_path) <= 300),
  thumb_path   text check (char_length(thumb_path) <= 300),
  kind         text not null check (kind in ('pdf', 'png', 'jpg')),
  width_pt     numeric not null check (width_pt > 0 and width_pt < 5000),
  height_pt    numeric not null check (height_pt > 0 and height_pt < 5000),
  published    boolean not null default false,
  sort_order   int not null default 0,
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index templates_list on public.templates (published, sort_order, created_at);
create trigger templates_updated_at before update on public.templates
  for each row execute function private.set_updated_at();

alter table public.templates enable row level security;

create policy "templates: published for everyone" on public.templates for select to anon, authenticated
  using (published or (select private.is_admin()));
create policy "templates: admins add" on public.templates for insert to authenticated
  with check ((select private.is_admin()));
create policy "templates: admins change" on public.templates for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "templates: admins delete" on public.templates for delete to authenticated
  using ((select private.is_admin()));

grant select on public.templates to anon;
grant select, insert, update, delete on public.templates to authenticated, service_role;

-- ------------------------------------------------------------------ storage: template files

-- Public bucket: files are read by URL, without signing in. Paths are random uuids.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('templates', 'templates', true, 20971520, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy "templates: admins read" on storage.objects for select to authenticated
  using (bucket_id = 'templates' and (select private.is_admin()));
create policy "templates: admins upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'templates' and (select private.is_admin()));
create policy "templates: admins update" on storage.objects for update to authenticated
  using (bucket_id = 'templates' and (select private.is_admin()))
  with check (bucket_id = 'templates' and (select private.is_admin()));
create policy "templates: admins delete" on storage.objects for delete to authenticated
  using (bucket_id = 'templates' and (select private.is_admin()));
