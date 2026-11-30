-- Security and rules of the gift list (lista de presentes).
--
-- Same pattern as rls.sql: one DO block that always ends by raising an exception, so
-- nothing it creates is kept. Success raises ALL_GIFT_TESTS_PASSED.

do $tests$
declare
  host_a  uuid := '00000000-0000-4000-a000-0000000000c1';
  host_b  uuid := '00000000-0000-4000-a000-0000000000c2';
  event_a uuid;
  event_b uuid;
  guest_1 uuid;
  guest_2 uuid;
  guest_b uuid;
  t1      text := 'gift-token-one-abcdefghij';
  t2      text := 'gift-token-two-abcdefghij';
  tb      text := 'gift-token-bbb-abcdefghij';
  fridge  uuid;
  plates  uuid;
  trip    uuid;
  other   uuid;
  n       int;
  j       jsonb;
  checks  int := 0;
begin
  insert into auth.users (id, email, aud, role)
  values (host_a, 'gift-a@test.invalid', 'authenticated', 'authenticated'),
         (host_b, 'gift-b@test.invalid', 'authenticated', 'authenticated');

  -- ---------------------------------------------------------------- host A makes a list
  perform set_config('request.jwt.claims', json_build_object('sub', host_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.events (name) values ('Casamento') returning id into event_a;
  insert into public.guests (event_id, display_name) values (event_a, 'Maria') returning id into guest_1;
  insert into public.guests (event_id, display_name) values (event_a, 'Carlos') returning id into guest_2;
  insert into public.invites (event_id, guest_id, token_hash) values
    (event_a, guest_1, sha256(convert_to(t1, 'UTF8'))),
    (event_a, guest_2, sha256(convert_to(t2, 'UTF8')));
  insert into public.gifts (event_id, name, quantity) values (event_a, 'Frigorífico', 1) returning id into fridge;
  insert into public.gifts (event_id, name, quantity, sort_order) values (event_a, 'Pratos', 12, 1) returning id into plates;
  insert into public.gifts (event_id, name, quantity, sort_order) values (event_a, 'Lua de mel', null, 2) returning id into trip;

  begin
    insert into public.gifts (event_id, name, url) values (event_a, 'Mau link', 'javascript:alert(1)');
    raise exception 'FAIL: a gift link must be a web address';
  exception when check_violation then checks := checks + 1;
  end;

  -- ---------------------------------------------------------------- host B cannot see or touch it
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.gifts where event_id = event_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s gifts'; end if;
  update public.gifts set name = 'Hacked' where id = fridge;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B cannot change A''s gifts'; end if;
  begin
    insert into public.gifts (event_id, name) values (event_a, 'Intruso');
    raise exception 'FAIL: B cannot add to A''s list';
  exception when insufficient_privilege then null;
  end;
  checks := checks + 3;

  insert into public.events (name) values ('Outro') returning id into event_b;
  insert into public.guests (event_id, display_name) values (event_b, 'Bruno') returning id into guest_b;
  insert into public.invites (event_id, guest_id, token_hash) values (event_b, guest_b, sha256(convert_to(tb, 'UTF8')));
  insert into public.gifts (event_id, name) values (event_b, 'Do B') returning id into other;

  -- ---------------------------------------------------------------- guests, with only their link
  execute 'reset role';
  execute 'set local role anon';
  begin
    select count(*) into n from public.gifts;
    raise exception 'FAIL: anonymous visitors cannot read the gifts table';
  exception when insufficient_privilege then checks := checks + 1;
  end;
  begin
    insert into public.gift_picks (gift_id, event_id, guest_id) values (fridge, event_a, guest_1);
    raise exception 'FAIL: anonymous visitors cannot write picks directly';
  exception when insufficient_privilege then checks := checks + 1;
  end;

  j := public.gifts_by_token(t1);
  if jsonb_array_length(j -> 'gifts') <> 3 then raise exception 'FAIL: a guest sees the whole list'; end if;
  if (j -> 'gifts' -> 0 ->> 'name') <> 'Frigorífico' then raise exception 'FAIL: the list keeps its order'; end if;
  if public.gifts_by_token('wrong-token-abcdefghijk') is not null then raise exception 'FAIL: an unknown link sees nothing'; end if;
  checks := checks + 3;

  -- One of a kind: the first guest takes it, the second cannot.
  j := public.pick_gift(t1, fridge, 1);
  if not (j ->> 'ok')::boolean then raise exception 'FAIL: a guest chooses a gift: %', j; end if;
  j := public.pick_gift(t2, fridge, 1);
  if j ->> 'error' is distinct from 'full' then raise exception 'FAIL: a taken gift cannot be chosen again'; end if;
  checks := checks + 2;

  -- Several wanted: each says how many, never past the total.
  j := public.pick_gift(t1, plates, 8);
  if (j ->> 'taken')::int <> 8 then raise exception 'FAIL: 8 of 12 plates taken'; end if;
  j := public.pick_gift(t2, plates, 5);
  if j ->> 'error' is distinct from 'full' or (j ->> 'left')::int <> 4 then raise exception 'FAIL: only 4 plates left: %', j; end if;
  j := public.pick_gift(t2, plates, 4);
  if (j ->> 'taken')::int <> 12 then raise exception 'FAIL: the last 4 plates'; end if;
  j := public.pick_gift(t1, plates, 6); -- changing one's own number frees the rest
  if (j ->> 'taken')::int <> 10 then raise exception 'FAIL: a guest gives fewer: %', j; end if;
  checks := checks + 4;

  -- No limit: everyone can choose it, one each.
  j := public.pick_gift(t1, trip, 5);
  if (j ->> 'mine')::int <> 1 then raise exception 'FAIL: an open gift counts one per guest'; end if;
  j := public.pick_gift(t2, trip, 1);
  if (j ->> 'taken')::int <> 2 then raise exception 'FAIL: two guests share an open gift'; end if;
  checks := checks + 2;

  -- Giving up frees the gift for others.
  j := public.pick_gift(t1, fridge, 0);
  j := public.pick_gift(t2, fridge, 1);
  if not (j ->> 'ok')::boolean then raise exception 'FAIL: a freed gift can be chosen'; end if;
  checks := checks + 1;

  -- A guest only sees their own picks as theirs, and cannot reach another event's gifts.
  j := public.gifts_by_token(t1);
  if (j -> 'gifts' -> 0 ->> 'mine')::int <> 0 or (j -> 'gifts' -> 0 ->> 'taken')::int <> 1 then raise exception 'FAIL: taken by someone else'; end if;
  if (j -> 'gifts' -> 1 ->> 'mine')::int <> 6 then raise exception 'FAIL: my plates'; end if;
  if j::text like '%Carlos%' then raise exception 'FAIL: guests never see who took a gift'; end if;
  j := public.pick_gift(t1, other, 1);
  if j ->> 'error' is distinct from 'not_found' then raise exception 'FAIL: a guest cannot pick another event''s gift'; end if;
  j := public.pick_gift(t1, plates, -1);
  if j ->> 'error' is distinct from 'invalid_quantity' then raise exception 'FAIL: negative quantities are refused'; end if;
  checks := checks + 5;

  -- A revoked link can no longer pick.
  execute 'reset role';
  update public.invites set status = 'revoked' where guest_id = guest_1;
  execute 'set local role anon';
  j := public.pick_gift(t1, trip, 0);
  if j ->> 'error' is distinct from 'invalid_link' then raise exception 'FAIL: a revoked link cannot pick'; end if;
  checks := checks + 1;

  -- ---------------------------------------------------------------- the host sees who gives what
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.gift_picks where event_id = event_a;
  if n <> 5 then raise exception 'FAIL: the host sees every pick (got %)', n; end if;
  delete from public.gift_picks where gift_id = fridge;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the host can free a gift'; end if;
  begin
    insert into public.gift_picks (gift_id, event_id, guest_id) values (fridge, event_a, guest_1);
    raise exception 'FAIL: the host does not pick for guests';
  exception when insufficient_privilege then null;
  end;
  checks := checks + 3;

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', host_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.gift_picks where event_id = event_a;
  if n <> 0 then raise exception 'FAIL: B cannot see A''s picks'; end if;
  checks := checks + 1;

  execute 'reset role';
  raise exception 'ALL_GIFT_TESTS_PASSED (% checks)', checks;
end
$tests$;
