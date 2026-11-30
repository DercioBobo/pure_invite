-- Visitors without an account could not read published templates: the read policy also asked
-- private.is_admin(), which anon may not call, so the whole query was refused. Visitors now
-- have a policy of their own that only looks at `published`.

drop policy "templates: published for everyone" on public.templates;

create policy "templates: published for visitors" on public.templates for select to anon
  using (published);
create policy "templates: published, or all for admins" on public.templates for select to authenticated
  using (published or (select private.is_admin()));
