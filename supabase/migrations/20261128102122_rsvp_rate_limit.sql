-- One invite link can change its answer at most 20 times in 10 minutes, so a leaked or
-- scripted link cannot flood the host's history and notifications. Same function as
-- before plus the throttle; new error: 'too_many'.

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
  v_allow boolean;
  v_max int;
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

revoke all on function public.submit_rsvp(text, text, int, text, text) from public;
grant execute on function public.submit_rsvp(text, text, int, text, text) to anon, authenticated;
