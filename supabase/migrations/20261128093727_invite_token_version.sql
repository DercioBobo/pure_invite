-- Invite links are derived on the server: token = HMAC(secret, invite id + version).
-- Only the SHA-256 of the token is stored, yet the host can get the same link again
-- (e.g. to reprint a PDF). Bumping the version gives the guest a new link and makes
-- the old one stop working.

alter table public.invites
  add column token_version int not null default 1 check (token_version between 1 and 1000);
