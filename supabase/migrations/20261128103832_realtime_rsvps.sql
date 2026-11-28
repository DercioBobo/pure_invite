-- Live dashboard: stream changes to answers and invite opens to the host's browser.
-- Supabase Realtime applies the same row-level security, so a host only receives
-- changes for their own events.
alter publication supabase_realtime add table public.rsvps, public.invites;
