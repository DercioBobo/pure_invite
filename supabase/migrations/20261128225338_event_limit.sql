-- Each account can have at most 2 events at a time (archived events don't count),
-- matching the 2 invitations the editor lets you work on. Error message: 'event_limit'.

create function private.enforce_event_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.events where owner_id = new.owner_id and status <> 'archived') >= 2 then
    raise exception 'event_limit' using hint = 'An account can have at most 2 events.';
  end if;
  return new;
end $$;

revoke all on function private.enforce_event_limit() from public, anon, authenticated;

create trigger events_limit before insert on public.events
  for each row execute function private.enforce_event_limit();
