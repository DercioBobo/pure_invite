-- "Válido para 2 pessoas": how many people one invite is for (the guest included).
-- When set, it decides the companions on the RSVP page (seats - 1), instead of the
-- event-wide setting. Null = use the event setting, as before.

alter table public.guests
  add column seats smallint check (seats between 1 and 21);

-- The shared lookup now also returns the guest's seats.
drop function private.invite_for_token(text);
create function private.invite_for_token(p_token text)
returns table (
  invite_id uuid, guest_id uuid, event_id uuid, guest_name text,
  event_name text, event_type text, starts_at timestamptz, timezone text,
  venue_name text, venue_address text, map_url text, rsvp_deadline timestamptz,
  settings jsonb, event_status text,
  response text, companions int, dietary text, message text, responded_at timestamptz,
  seats smallint
)
language sql stable security definer set search_path = '' as $$
  select i.id, g.id, e.id, g.display_name,
         e.name, e.type, e.starts_at, e.timezone,
         e.venue_name, e.venue_address, e.map_url, e.rsvp_deadline,
         e.settings, e.status,
         r.response, r.companions, r.dietary, r.message, r.responded_at,
         g.seats
  from public.invites i
  join public.guests g on g.id = i.guest_id
  join public.events e on e.id = i.event_id
  left join public.rsvps r on r.guest_id = g.id
  where p_token is not null
    and char_length(p_token) between 16 and 64
    and i.status = 'active'
    and i.token_hash = sha256(convert_to(p_token, 'UTF8'));
$$;
revoke all on function private.invite_for_token(text) from public, anon, authenticated;

-- Companions allowed for one invite: from its seats when set, otherwise the event setting.
create function private.companion_limit(p_settings jsonb, p_seats smallint, out allow boolean, out max int)
language sql immutable set search_path = '' as $$
  select
    case when p_seats is not null then p_seats > 1 else coalesce((p_settings ->> 'allow_companions')::boolean, false) end,
    case when p_seats is not null then least(p_seats - 1, 20) else least(coalesce((p_settings ->> 'max_companions')::int, 0), 20) end;
$$;
revoke all on function private.companion_limit(jsonb, smallint) from public, anon, authenticated;

create or replace function public.invite_by_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v record;
  l record;
begin
  select * into v from private.invite_for_token(p_token);
  if not found then
    return null;
  end if;
  select * into l from private.companion_limit(v.settings, v.seats);
  return jsonb_build_object(
    'guest', jsonb_build_object('name', v.guest_name, 'seats', v.seats),
    'event', jsonb_build_object(
      'name', v.event_name, 'type', v.event_type, 'starts_at', v.starts_at, 'timezone', v.timezone,
      'venue_name', v.venue_name, 'venue_address', v.venue_address, 'map_url', v.map_url,
      'rsvp_deadline', v.rsvp_deadline,
      'allow_companions', l.allow,
      'max_companions', l.max,
      'ask_dietary', coalesce((v.settings ->> 'ask_dietary')::boolean, false),
      'ask_message', coalesce((v.settings ->> 'ask_message')::boolean, false)
    ),
    'rsvp', case when v.response is null then null else jsonb_build_object(
      'response', v.response, 'companions', v.companions, 'dietary', v.dietary,
      'message', v.message, 'responded_at', v.responded_at) end,
    'can_respond', v.event_status <> 'archived' and (v.rsvp_deadline is null or now() <= v.rsvp_deadline)
  );
end $$;

create or replace function public.submit_rsvp(
  p_token text,
  p_response text,
  p_companions int default 0,
  p_dietary text default null,
  p_message text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  l record;
  v_companions int := coalesce(p_companions, 0);
  v_dietary text;
  v_message text;
  v_recent int;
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

  select count(*) into v_recent
  from public.rsvp_history
  where guest_id = v.guest_id and at > now() - interval '10 minutes';
  if v_recent >= 20 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  select * into l from private.companion_limit(v.settings, v.seats);
  if p_response <> 'yes' or not l.allow then
    v_companions := 0;
  elsif v_companions < 0 or v_companions > l.max then
    return jsonb_build_object('ok', false, 'error', 'too_many_companions', 'max', l.max);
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
