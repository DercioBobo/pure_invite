-- The service role (secret key, server-side only) is Supabase's admin role: it bypasses RLS
-- and is used by trusted server code such as notification jobs and test setup. This project
-- does not grant it table access automatically, so do it explicitly. Nothing changes for
-- anonymous visitors or signed-in hosts.

grant usage on schema public, private to service_role;
grant select, insert, update, delete on public.profiles, public.events, public.designs, public.guests,
                                        public.invites, public.rsvps, public.rsvp_history to service_role;
grant usage, select on all sequences in schema public to service_role;
