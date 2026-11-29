-- Security tests for the schema: who can see and change what.
--
-- Runs against a real database (npm run test:db). Everything happens inside one
-- DO block that always ends by raising an exception, so every row it creates is
-- rolled back: success raises ALL_RLS_TESTS_PASSED, a failure raises FAIL: <reason>.

do $tests$
declare
  host_a   uuid := '00000000-0000-4000-a000-00000000000a';
  host_b   uuid := '00000000-0000-4000-a000-00000000000b';
  event_a  uuid;
  event_a2 uuid;
  event_b  uuid;
  guest_a  uuid;
  guest_a2 uuid;
  token    text := 'test-token-abcdefghijklmnop';
  n        int;
  j        jsonb;
  checks   int := 0;
  i        int;
begin
  -- ---------------------------------------------------------------- fixtures (as postgres)
  insert into auth.users (id, email, aud, role)
  values (host_a, 'host-a@test.invalid', 'authenticated', 'authenticated'),
         (host_b, 'host-b@test.invalid', 'authenticated', 'authenticated');

  select count(*) into n from public.profiles where id in (host_a, host_b);
  if n <> 2 then raise exception 'FAIL: a profile is created for each new account'; end if;
  checks := checks + 1;

  -- ---------------------------------------------------------------- host A
  perform set_config('request.jwt.claims', json_build_object('sub', host_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.events (name) values ('Casamento Ana & João') returning id into event_a;
  insert into public.events (name) values ('Aniversário') returning id into event_a2;
  select count(*) into n from public.events where id = event_a and owner_id = host_a;
  if n <> 1 then raise exception 'FAIL: a new event belongs to its creator'; end if;
  checks := checks + 1;

  -- At most 2 events per account.
  begin
    insert into public.events (name) values ('Terceiro evento');
    raise exception 'FAIL: an account cannot have a third event';
  exception when raise_exception then
    if sqlerrm <> 'event_limit' then raise; end if;
    checks := checks + 1;
  end;

  begin
    insert into public.events (name, owner_id) values ('Fake', host_b);
    raise exception 'FAIL: a host cannot create an event owned by someone else';
  exception when insufficient_privilege then checks := checks + 1;
  end;

  insert into public.guests (event_id, display_name, data)
  values (event_a, 'Maria da Conceição', '{"Nome": "Maria da Conceição", "Mesa": "4"}') returning id into guest_a;
  insert into public.guests (event_id, display_name) values (event_a2, 'Outro') returning id into guest_a2;
  insert into public.invites (event_id, guest_id, token_hash)
  values (event_a, guest_a, sha256(convert_to(token, 'UTF8')));
  insert into public.designs (event_id, kind, width_pt, height_pt) values (event_a, 'pdf', 419.53, 595.28);

  -- An invite cannot point at a guest from another event.
  begin
    insert into public.invites (event_id, guest_id, token_hash)
    values (event_a, guest_a2, sha256(convert_to('another-token-1234567', 'UTF8')));
    raise exception 'FAIL: an invite cannot mix two events';
  exception when foreign_key_violation then checks := checks + 1;
  end;

  -- Optimistic locking: every update bumps the design version.
  update public.designs set fields = '[{"id": "f1"}]' where event_id = event_a;
  select version into n from public.designs where event_id = event_a;
  if n <> 2 then raise exception 'FAIL: updating a design bumps its version'; end if;
  checks := checks + 1;

  -- ---------------------------------------------------------------- host B (an attacker)
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.events (name) values ('Evento do B') returning id into event_b;

  select count(*) into n from public.events where owner_id = host_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s events'; end if;
  select count(*) into n from public.guests where event_id = event_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s guests'; end if;
  select count(*) into n from public.invites where event_id = event_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s invites'; end if;
  select count(*) into n from public.designs where event_id = event_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s design'; end if;
  select count(*) into n from public.profiles where id = host_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s profile'; end if;
  checks := checks + 5;

  update public.guests set display_name = 'hacked' where id = guest_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B cannot change A''s guests'; end if;
  delete from public.events where id = event_a;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B cannot delete A''s event'; end if;
  checks := checks + 2;

  begin
    insert into public.guests (event_id, display_name) values (event_a, 'Intruso');
    raise exception 'FAIL: B cannot add guests to A''s event';
  exception when insufficient_privilege then checks := checks + 1;
  end;

  begin
    insert into public.rsvps (event_id, guest_id, response) values (event_a, guest_a, 'no');
    raise exception 'FAIL: B cannot answer for A''s guests';
  exception when insufficient_privilege then checks := checks + 1;
  end;

  begin
    update public.events set owner_id = host_b where id = event_a;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL: B cannot take over A''s event'; end if;
    checks := checks + 1;
  end;

  -- Storage: only inside your own folder.
  begin
    insert into storage.objects (bucket_id, name) values ('designs', host_a || '/' || event_a || '/x.pdf');
    raise exception 'FAIL: B cannot upload into A''s design folder';
  exception when insufficient_privilege then checks := checks + 1;
  end;
  insert into storage.objects (bucket_id, name) values ('designs', host_b || '/' || event_b || '/x.pdf');
  select count(*) into n from storage.objects where bucket_id = 'designs' and name like host_a || '/%';
  if n <> 0 then raise exception 'FAIL: B cannot list A''s design files'; end if;
  checks := checks + 1;

  -- ---------------------------------------------------------------- anonymous guest
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';

  begin
    select count(*) into n from public.guests;
    raise exception 'FAIL: anonymous visitors cannot read the guests table';
  exception when insufficient_privilege then checks := checks + 1;
  end;
  begin
    select count(*) into n from public.events;
    raise exception 'FAIL: anonymous visitors cannot read the events table';
  exception when insufficient_privilege then checks := checks + 1;
  end;
  begin
    perform private.is_event_owner(event_a);
    raise exception 'FAIL: anonymous visitors cannot call private helpers';
  exception when insufficient_privilege then checks := checks + 1;
  end;

  j := public.invite_by_token(token);
  if j -> 'guest' ->> 'name' is distinct from 'Maria da Conceição' or j -> 'event' ->> 'name' is distinct from 'Casamento Ana & João' then
    raise exception 'FAIL: a valid link shows its guest and event, got %', j;
  end if;
  if j ? 'guest_id' or (j -> 'guest') ? 'data' or j::text like '%Mesa%' then
    raise exception 'FAIL: the RSVP page gets no internal ids or other guest data';
  end if;
  if public.invite_by_token('wrong-token-abcdefghijk') is not null or public.invite_by_token('short') is not null then
    raise exception 'FAIL: an unknown link shows nothing';
  end if;
  checks := checks + 3;

  perform public.mark_invite_opened(token);
  j := public.submit_rsvp(token, 'yes', 3, 'vegetariano', 'Lá estaremos!');
  if (j ->> 'ok')::boolean is not true then raise exception 'FAIL: a guest can answer, got %', j; end if;
  if (j -> 'rsvp' ->> 'companions')::int <> 0 then raise exception 'FAIL: companions are ignored when the event does not allow them'; end if;
  if j -> 'rsvp' ->> 'dietary' is not null then raise exception 'FAIL: dietary notes are ignored when not asked'; end if;
  if j -> 'rsvp' ->> 'message' is distinct from 'Lá estaremos!' then raise exception 'FAIL: the message is saved'; end if;
  checks := checks + 4;

  j := public.submit_rsvp(token, 'maybe');
  if (j ->> 'ok')::boolean is not true then raise exception 'FAIL: a guest can change the answer'; end if;
  j := public.submit_rsvp(token, 'sim');
  if j ->> 'error' is distinct from 'invalid_response' then raise exception 'FAIL: unknown answers are rejected'; end if;
  j := public.submit_rsvp('wrong-token-abcdefghijk', 'yes');
  if j ->> 'error' is distinct from 'invalid_link' then raise exception 'FAIL: an unknown link cannot answer'; end if;
  checks := checks + 3;

  -- ---------------------------------------------------------------- back to postgres: verify and change settings
  execute 'reset role';

  select count(*) into n from public.rsvps where guest_id = guest_a and response = 'maybe' and source = 'guest';
  if n <> 1 then raise exception 'FAIL: one answer row per guest, updated in place'; end if;
  select count(*) into n from public.rsvp_history where guest_id = guest_a;
  if n <> 2 then raise exception 'FAIL: every answer is kept in the history (got %)', n; end if;
  select count(*) into n from public.invites where guest_id = guest_a and opened_at is not null;
  if n <> 1 then raise exception 'FAIL: opening the page is recorded'; end if;
  checks := checks + 3;

  update public.events set settings = settings || '{"allow_companions": true, "max_companions": 2}' where id = event_a;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  j := public.submit_rsvp(token, 'yes', 2);
  if (j -> 'rsvp' ->> 'companions')::int <> 2 then raise exception 'FAIL: companions up to the limit are accepted, got %', j; end if;
  j := public.submit_rsvp(token, 'yes', 3);
  if j ->> 'error' is distinct from 'too_many_companions' then raise exception 'FAIL: companions over the limit are rejected'; end if;
  j := public.submit_rsvp(token, 'no', 2);
  if (j -> 'rsvp' ->> 'companions')::int <> 0 then raise exception 'FAIL: "not attending" has no companions'; end if;
  checks := checks + 3;

  -- "Válido para 4 pessoas": the invite's seats decide the companions (3), not the event's limit (2).
  execute 'reset role';
  update public.guests set seats = 4 where id = guest_a;
  execute 'set local role anon';
  j := public.invite_by_token(token);
  if (j -> 'event' ->> 'max_companions')::int <> 3 or not (j -> 'event' ->> 'allow_companions')::boolean then
    raise exception 'FAIL: the page offers seats - 1 companions, got %', j -> 'event';
  end if;
  j := public.submit_rsvp(token, 'yes', 3);
  if (j -> 'rsvp' ->> 'companions')::int is distinct from 3 then raise exception 'FAIL: companions up to the seats are accepted, got %', j; end if;
  j := public.submit_rsvp(token, 'yes', 4);
  if j ->> 'error' is distinct from 'too_many_companions' or (j ->> 'max')::int <> 3 then raise exception 'FAIL: companions over the seats are rejected, got %', j; end if;
  execute 'reset role';
  update public.guests set seats = 1 where id = guest_a;
  execute 'set local role anon';
  j := public.submit_rsvp(token, 'yes', 1);
  if (j -> 'rsvp' ->> 'companions')::int is distinct from 0 or (public.invite_by_token(token) -> 'event' ->> 'allow_companions')::boolean then
    raise exception 'FAIL: an invite for 1 person has no companions, got %', j;
  end if;
  execute 'reset role';
  update public.guests set seats = null where id = guest_a;
  execute 'set local role anon';
  checks := checks + 4;

  -- A link cannot change its answer endlessly: after 20 changes in 10 minutes it is refused.
  for i in 1..30 loop
    j := public.submit_rsvp(token, case when i % 2 = 0 then 'yes' else 'no' end);
    exit when j ->> 'error' = 'too_many';
  end loop;
  if j ->> 'error' is distinct from 'too_many' then raise exception 'FAIL: rapid answer changes are throttled'; end if;
  checks := checks + 1;

  execute 'reset role';
  update public.events set rsvp_deadline = now() - interval '1 day' where id = event_a;
  execute 'set local role anon';
  j := public.submit_rsvp(token, 'yes');
  if j ->> 'error' is distinct from 'closed' then raise exception 'FAIL: answers are refused after the deadline'; end if;
  if (public.invite_by_token(token) ->> 'can_respond')::boolean then raise exception 'FAIL: the page knows the deadline passed'; end if;
  checks := checks + 2;

  execute 'reset role';
  update public.invites set status = 'revoked' where guest_id = guest_a;
  execute 'set local role anon';
  if public.invite_by_token(token) is not null then raise exception 'FAIL: a revoked link shows nothing'; end if;
  checks := checks + 1;

  -- ---------------------------------------------------------------- host A sees the answers, B does not
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.rsvps where event_id = event_a;
  if n <> 1 then raise exception 'FAIL: the host sees their guests'' answers'; end if;
  select count(*) into n from public.rsvp_history where event_id = event_a;
  if n < 2 then raise exception 'FAIL: the host sees the answer history'; end if;
  begin
    delete from public.rsvp_history where event_id = event_a;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL: history cannot be deleted'; end if;
  exception when insufficient_privilege then null;
  end;
  checks := checks + 3;

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.rsvps where event_id = event_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s answers'; end if;
  checks := checks + 1;

  execute 'reset role';
  raise exception 'ALL_RLS_TESTS_PASSED (% checks)', checks;
end
$tests$;
