-- Pure Invite: core schema.
--
-- Every row belongs to an event, and a host can only see or change rows of events
-- they own (row-level security). Guests never touch tables: the RSVP page uses the
-- three token functions at the bottom, which reveal one invite and nothing else.
--
-- Decisions: one invite per guest (no groups yet); tokens are stored only as a
-- SHA-256 hash; internal helpers live in the `private` schema, which the API does
-- not expose.

create schema if not exists private;
-- Signed-in users need it so RLS policies can call private.is_event_owner().
grant usage on schema private to authenticated;

-- ------------------------------------------------------------------ helpers

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ------------------------------------------------------------------ profiles

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  locale       text not null default 'pt-MZ' check (locale in ('pt-MZ', 'en')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- A profile is created for every new account.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 120));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ------------------------------------------------------------------ events

create table public.events (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 200),
  type          text not null default 'wedding'
                check (type in ('wedding', 'birthday', 'anniversary', 'graduation', 'baptism', 'baby_shower', 'corporate', 'other')),
  starts_at     timestamptz,
  timezone      text not null default 'Africa/Maputo' check (char_length(timezone) <= 64),
  venue_name    text check (char_length(venue_name) <= 200),
  venue_address text check (char_length(venue_address) <= 500),
  map_url       text check (map_url ~ '^https://' and char_length(map_url) <= 2000),
  rsvp_deadline timestamptz,
  -- allow_companions, max_companions, ask_dietary, ask_message
  settings      jsonb not null
                default '{"allow_companions": false, "max_companions": 0, "ask_dietary": false, "ask_message": true}'
                check (jsonb_typeof(settings) = 'object'),
  -- Column names of the imported guest list, in order.
  guest_columns text[] not null default '{}',
  status        text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index events_owner_idx on public.events (owner_id);
create trigger events_updated_at before update on public.events
  for each row execute function private.set_updated_at();

-- True when the signed-in user owns the event. Used by every child-table policy.
create function private.is_event_owner(p_event_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events where id = p_event_id and owner_id = (select auth.uid()));
$$;

-- ------------------------------------------------------------------ designs

create table public.designs (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null unique references public.events (id) on delete cascade,
  kind         text not null check (kind in ('pdf', 'png', 'jpg')),
  -- Object in the `designs` bucket: {owner_id}/{event_id}/{file}
  storage_path text check (char_length(storage_path) <= 500),
  file_name    text check (char_length(file_name) <= 255),
  page_index   int not null default 0 check (page_index >= 0),
  width_pt     numeric not null check (width_pt > 0 and width_pt <= 5000),
  height_pt    numeric not null check (height_pt > 0 and height_pt <= 5000),
  fields       jsonb not null default '[]' check (jsonb_typeof(fields) = 'array'),
  -- Bumped on every update; clients update "where version = <known>" to detect a newer save.
  version      int not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create function private.bump_design_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
create trigger designs_version before update on public.designs
  for each row execute function private.bump_design_version();

-- ------------------------------------------------------------------ guests

create table public.guests (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  -- The guest's cells, keyed by column name (see events.guest_columns).
  data         jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 16384),
  display_name text not null default '' check (char_length(display_name) <= 300),
  phone        text check (char_length(phone) <= 40),
  email        text check (char_length(email) <= 320),
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, event_id) -- lets invites/rsvps prove their guest is in the same event
);
create index guests_event_idx on public.guests (event_id, sort_order);
create trigger guests_updated_at before update on public.guests
  for each row execute function private.set_updated_at();

-- ------------------------------------------------------------------ invites

create table public.invites (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  guest_id   uuid not null unique,
  -- SHA-256 of the token in the guest's link. The token itself is never stored.
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  status     text not null default 'active' check (status in ('active', 'revoked')),
  opened_at  timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (guest_id, event_id) references public.guests (id, event_id) on delete cascade
);
create index invites_event_idx on public.invites (event_id);
create trigger invites_updated_at before update on public.invites
  for each row execute function private.set_updated_at();

-- ------------------------------------------------------------------ rsvps

create table public.rsvps (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  guest_id     uuid not null unique,
  response     text not null check (response in ('yes', 'no', 'maybe')),
  companions   int not null default 0 check (companions between 0 and 20),
  dietary      text check (char_length(dietary) <= 500),
  message      text check (char_length(message) <= 1000),
  -- 'host' when the host records an answer by hand (e.g. a phone call).
  source       text not null default 'guest' check (source in ('guest', 'host')),
  responded_at timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (guest_id, event_id) references public.guests (id, event_id) on delete cascade
);
create index rsvps_event_idx on public.rsvps (event_id);
create trigger rsvps_updated_at before update on public.rsvps
  for each row execute function private.set_updated_at();

-- Every answer and change, for the host's timeline. Written only by the trigger below.
create table public.rsvp_history (
  id         bigint generated always as identity primary key,
  event_id   uuid not null references public.events (id) on delete cascade,
  guest_id   uuid not null references public.guests (id) on delete cascade,
  response   text not null,
  companions int not null,
  source     text not null,
  at         timestamptz not null default now()
);
create index rsvp_history_event_idx on public.rsvp_history (event_id, at desc);

create function private.record_rsvp_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or (new.response, new.companions) is distinct from (old.response, old.companions) then
    insert into public.rsvp_history (event_id, guest_id, response, companions, source)
    values (new.event_id, new.guest_id, new.response, new.companions, new.source);
  end if;
  return new;
end $$;
create trigger rsvps_history after insert or update on public.rsvps
  for each row execute function private.record_rsvp_history();

-- ------------------------------------------------------------------ row-level security

alter table public.profiles     enable row level security;
alter table public.events       enable row level security;
alter table public.designs      enable row level security;
alter table public.guests       enable row level security;
alter table public.invites      enable row level security;
alter table public.rsvps        enable row level security;
alter table public.rsvp_history enable row level security;

create policy "own profile: read" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own events: read" on public.events for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "own events: create" on public.events for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "own events: update" on public.events for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "own events: delete" on public.events for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "own event's design" on public.designs for all to authenticated
  using (private.is_event_owner(event_id)) with check (private.is_event_owner(event_id));
create policy "own event's guests" on public.guests for all to authenticated
  using (private.is_event_owner(event_id)) with check (private.is_event_owner(event_id));
create policy "own event's invites" on public.invites for all to authenticated
  using (private.is_event_owner(event_id)) with check (private.is_event_owner(event_id));
-- Hosts may also record answers by hand.
create policy "own event's rsvps" on public.rsvps for all to authenticated
  using (private.is_event_owner(event_id)) with check (private.is_event_owner(event_id));
create policy "own event's rsvp history: read" on public.rsvp_history for select to authenticated
  using (private.is_event_owner(event_id));

-- Table privileges: nothing for anonymous visitors; RLS narrows what signed-in users see.
revoke all on public.profiles, public.events, public.designs, public.guests,
              public.invites, public.rsvps, public.rsvp_history from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.events, public.designs, public.guests,
                                        public.invites, public.rsvps to authenticated;
grant select on public.rsvp_history to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_event_owner(uuid) to authenticated;

-- ------------------------------------------------------------------ guest functions (token-based)

-- Shared lookup: the active invite for a token, with its guest, event and answer.
create function private.invite_for_token(p_token text)
returns table (
  invite_id uuid, guest_id uuid, event_id uuid, guest_name text,
  event_name text, event_type text, starts_at timestamptz, timezone text,
  venue_name text, venue_address text, map_url text, rsvp_deadline timestamptz,
  settings jsonb, event_status text,
  response text, companions int, dietary text, message text, responded_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select i.id, g.id, e.id, g.display_name,
         e.name, e.type, e.starts_at, e.timezone,
         e.venue_name, e.venue_address, e.map_url, e.rsvp_deadline,
         e.settings, e.status,
         r.response, r.companions, r.dietary, r.message, r.responded_at
  from public.invites i
  join public.guests g on g.id = i.guest_id
  join public.events e on e.id = i.event_id
  left join public.rsvps r on r.guest_id = g.id
  where p_token is not null
    and char_length(p_token) between 16 and 64
    and i.status = 'active'
    and i.token_hash = sha256(convert_to(p_token, 'UTF8'));
$$;

-- What the RSVP page shows. Null for an unknown or revoked link.
create function public.invite_by_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v record;
begin
  select * into v from private.invite_for_token(p_token);
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'guest', jsonb_build_object('name', v.guest_name),
    'event', jsonb_build_object(
      'name', v.event_name, 'type', v.event_type, 'starts_at', v.starts_at, 'timezone', v.timezone,
      'venue_name', v.venue_name, 'venue_address', v.venue_address, 'map_url', v.map_url,
      'rsvp_deadline', v.rsvp_deadline,
      'allow_companions', coalesce((v.settings ->> 'allow_companions')::boolean, false),
      'max_companions', coalesce((v.settings ->> 'max_companions')::int, 0),
      'ask_dietary', coalesce((v.settings ->> 'ask_dietary')::boolean, false),
      'ask_message', coalesce((v.settings ->> 'ask_message')::boolean, false)
    ),
    'rsvp', case when v.response is null then null else jsonb_build_object(
      'response', v.response, 'companions', v.companions, 'dietary', v.dietary,
      'message', v.message, 'responded_at', v.responded_at) end,
    'can_respond', v.event_status <> 'archived' and (v.rsvp_deadline is null or now() <= v.rsvp_deadline)
  );
end $$;

-- Called by the page itself after it loads in a browser (not by link-preview bots).
create function public.mark_invite_opened(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v record;
begin
  select * into v from private.invite_for_token(p_token);
  if found then
    update public.invites set opened_at = now() where id = v.invite_id and opened_at is null;
  end if;
end $$;

-- Saves (or changes) the guest's answer. Returns {ok: true, rsvp} or {ok: false, error}.
-- error: 'invalid_link' | 'closed' | 'invalid_response' | 'too_many_companions'
create function public.submit_rsvp(
  p_token text,
  p_response text,
  p_companions int default 0,
  p_dietary text default null,
  p_message text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_allow boolean;
  v_max int;
  v_companions int := coalesce(p_companions, 0);
  v_dietary text;
  v_message text;
begin
  select * into v from private.invite_for_token(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_link');
  end if;
  if v.event_status = 'archived' or (v.rsvp_deadline is not null and now() > v.rsvp_deadline) then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;
  if p_response is null or p_response not in ('yes', 'no', 'maybe') then
    return jsonb_build_object('ok', false, 'error', 'invalid_response');
  end if;

  v_allow := coalesce((v.settings ->> 'allow_companions')::boolean, false);
  v_max := least(coalesce((v.settings ->> 'max_companions')::int, 0), 20);
  if p_response <> 'yes' or not v_allow then
    v_companions := 0;
  elsif v_companions < 0 or v_companions > v_max then
    return jsonb_build_object('ok', false, 'error', 'too_many_companions', 'max', v_max);
  end if;

  if coalesce((v.settings ->> 'ask_dietary')::boolean, false) then
    v_dietary := nullif(left(btrim(p_dietary), 500), '');
  end if;
  if coalesce((v.settings ->> 'ask_message')::boolean, false) then
    v_message := nullif(left(btrim(p_message), 1000), '');
  end if;

  insert into public.rsvps (event_id, guest_id, response, companions, dietary, message, source)
  values (v.event_id, v.guest_id, p_response, v_companions, v_dietary, v_message, 'guest')
  on conflict (guest_id) do update
    set response = excluded.response, companions = excluded.companions, dietary = excluded.dietary,
        message = excluded.message, source = 'guest', responded_at = now();

  update public.invites set opened_at = now() where id = v.invite_id and opened_at is null;

  return jsonb_build_object('ok', true, 'rsvp', jsonb_build_object(
    'response', p_response, 'companions', v_companions, 'dietary', v_dietary, 'message', v_message));
end $$;

revoke all on function private.invite_for_token(text) from public, anon, authenticated;
revoke all on function public.invite_by_token(text) from public;
revoke all on function public.mark_invite_opened(text) from public;
revoke all on function public.submit_rsvp(text, text, int, text, text) from public;
grant execute on function public.invite_by_token(text) to anon, authenticated;
grant execute on function public.mark_invite_opened(text) to anon, authenticated;
grant execute on function public.submit_rsvp(text, text, int, text, text) to anon, authenticated;

-- ------------------------------------------------------------------ storage: design files

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('designs', 'designs', false, 20971520, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- Each host reads and writes only inside their own folder: {user_id}/...
create policy "designs: own folder read" on storage.objects for select to authenticated
  using (bucket_id = 'designs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "designs: own folder upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'designs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "designs: own folder update" on storage.objects for update to authenticated
  using (bucket_id = 'designs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'designs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "designs: own folder delete" on storage.objects for delete to authenticated
  using (bucket_id = 'designs' and (storage.foldername(name))[1] = (select auth.uid())::text);
