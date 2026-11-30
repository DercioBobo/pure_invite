-- Security of the templates added in the admin area.
--
-- Same pattern as rls.sql: one DO block that always ends by raising an exception, so
-- nothing it creates is kept. Success raises ALL_TEMPLATE_TESTS_PASSED.

do $tests$
declare
  boss   uuid := '00000000-0000-4000-a000-0000000000d1';
  host   uuid := '00000000-0000-4000-a000-0000000000d2';
  draft  uuid;
  live   uuid;
  n      int;
  b      boolean;
  checks int := 0;
begin
  insert into auth.users (id, email, aud, role)
  values (boss, 'tpl-admin@test.invalid', 'authenticated', 'authenticated'),
         (host, 'tpl-host@test.invalid', 'authenticated', 'authenticated');
  insert into public.admins (user_id) values (boss);

  -- ---------------------------------------------------------------- an admin adds templates
  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.is_admin() into b;
  if not b then raise exception 'FAIL: the admin is told they are admin'; end if;
  insert into public.templates (name, storage_path, kind, width_pt, height_pt)
  values ('Rascunho', 'x/design.pdf', 'pdf', 419.53, 595.28) returning id into draft;
  insert into public.templates (name, storage_path, kind, width_pt, height_pt, published)
  values ('Publicado', 'y/design.png', 'png', 595.28, 419.53, true) returning id into live;
  select count(*) into n from public.templates where id in (draft, live);
  if n <> 2 then raise exception 'FAIL: the admin sees drafts too'; end if;
  begin
    insert into public.templates (name, storage_path, kind, width_pt, height_pt) values ('Mau', 'z', 'gif', 1, 1);
    raise exception 'FAIL: only PDF, PNG or JPG';
  exception when check_violation then null;
  end;
  checks := checks + 3;

  -- ---------------------------------------------------------------- a host only sees what is published
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.is_admin() into b;
  if b then raise exception 'FAIL: a host is not admin'; end if;
  select count(*) into n from public.templates where id in (draft, live);
  if n <> 1 then raise exception 'FAIL: a host sees only published templates'; end if;
  update public.templates set name = 'Hacked' where id = live;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a host cannot change templates'; end if;
  delete from public.templates where id = live;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a host cannot delete templates'; end if;
  begin
    insert into public.templates (name, storage_path, kind, width_pt, height_pt, published)
    values ('Intruso', 'h/design.pdf', 'pdf', 1, 1, true);
    raise exception 'FAIL: a host cannot add templates';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.admins (user_id) values (host);
    raise exception 'FAIL: a host cannot make themselves admin';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.admins;
    raise exception 'FAIL: a host cannot read the admin list';
  exception when insufficient_privilege then null;
  end;
  checks := checks + 7;

  -- ---------------------------------------------------------------- visitors without an account
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(*) into n from public.templates where id in (draft, live);
  if n <> 1 then raise exception 'FAIL: visitors see only published templates'; end if;
  begin
    insert into public.templates (name, storage_path, kind, width_pt, height_pt) values ('Anon', 'a', 'pdf', 1, 1);
    raise exception 'FAIL: visitors cannot add templates';
  exception when insufficient_privilege then null;
  end;
  checks := checks + 2;

  execute 'reset role';
  raise exception 'ALL_TEMPLATE_TESTS_PASSED (% checks)', checks;
end
$tests$;
