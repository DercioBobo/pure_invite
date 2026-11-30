-- Lista de presentes: the gifts the hosts would like, and which guest gives what.
--
-- A gift is wanted once (quantity 1), a number of times (quantity N: each guest says how
-- many they give, until it is full), or without limit (quantity null: any number of guests
-- can choose it, e.g. "Contribuição para a lua de mel").
--
-- Guests never touch the tables: their page uses the two token functions at the bottom.
-- They see how many of each gift are taken, never who took them; the host sees who.

create table public.gifts (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 200),
  note       text check (char_length(note) <= 500),
  url        text check (url ~ '^https?://' and char_length(url) <= 2000),
  -- How many are wanted; null = no limit.
  quantity   int check (quantity between 1 and 999),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, event_id) -- lets a pick prove its gift is in the guest's event
);
create index gifts_event_idx on public.gifts (event_id, sort_order);
create trigger gifts_updated_at before update on public.gifts
  for each row execute function private.set_updated_at();

create table public.gift_picks (
  gift_id   uuid not null,
  event_id  uuid not null,
  guest_id  uuid not null,
  quantity  int not null default 1 check (quantity between 1 and 999),
  picked_at timestamptz not null default now(),
  primary key (gift_id, guest_id),
  foreign key (gift_id, event_id) references public.gifts (id, event_id) on delete cascade,
  foreign key (guest_id, event_id) references public.guests (id, event_id) on delete cascade
);
create index gift_picks_event_idx on public.gift_picks (event_id);
create index gift_picks_guest_idx on public.gift_picks (guest_id);

alter table public.gifts      enable row level security;
alter table public.gift_picks enable row level security;

create policy "own event's gifts" on public.gifts for all to authenticated
  using (private.is_event_owner(event_id)) with check (private.is_event_owner(event_id));
-- Hosts see who gives what and may free a gift (e.g. a guest changed their mind by phone).
create policy "own event's gift picks: read" on public.gift_picks for select to authenticated
  using (private.is_event_owner(event_id));
create policy "own event's gift picks: delete" on public.gift_picks for delete to authenticated
  using (private.is_event_owner(event_id));

revoke all on public.gifts, public.gift_picks from anon, authenticated;
grant select, insert, update, delete on public.gifts to authenticated;
grant select, delete on public.gift_picks to authenticated;
grant select, insert, update, delete on public.gifts, public.gift_picks to service_role;

-- ------------------------------------------------------------------ guest functions (token-based)

-- The gift list as one guest sees it. Null for an unknown or revoked link.
-- gifts: [{id, name, note, url, quantity, taken, mine}] where taken counts every guest's
-- picks (this one's included) and mine is this guest's.
create function public.gifts_by_token(p_token text) returns jsonb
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
    'event', jsonb_build_object('name', v.event_name, 'starts_at', v.starts_at),
    'can_pick', v.event_status <> 'archived',
    'gifts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'name', g.name, 'note', g.note, 'url', g.url, 'quantity', g.quantity,
               'taken', coalesce(t.taken, 0), 'mine', coalesce(m.quantity, 0))
             order by g.sort_order, g.created_at)
      from public.gifts g
      left join (select gift_id, sum(quantity)::int as taken from public.gift_picks
                 where event_id = v.event_id group by gift_id) t on t.gift_id = g.id
      left join public.gift_picks m on m.gift_id = g.id and m.guest_id = v.guest_id
      where g.event_id = v.event_id
    ), '[]'::jsonb)
  );
end $$;

-- Chooses a gift (or changes how many, or gives it up with 0). Returns {ok: true, taken, mine}
-- or {ok: false, error}. error: 'invalid_link' | 'closed' | 'not_found' | 'invalid_quantity'
-- | 'full' (with 'left': how many this guest can still take) | 'too_many'.
create function public.pick_gift(p_token text, p_gift_id uuid, p_quantity int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  g record;
  v_qty int := coalesce(p_quantity, 0);
  v_others int;
  v_mine int;
begin
  select * into v from private.invite_for_token(p_token);
  if not found then
    return jsonb_build_object('ok', false, 'error', 'invalid_link');
  end if;
  if v.event_status = 'archived' then
    return jsonb_build_object('ok', false, 'error', 'closed');
  end if;

  -- Locks the gift so two guests cannot take the last one at the same time.
  select * into g from public.gifts where id = p_gift_id and event_id = v.event_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_qty < 0 or v_qty > 999 then
    return jsonb_build_object('ok', false, 'error', 'invalid_quantity');
  end if;
  -- One of a kind, or no limit: a guest gives it or not.
  if (g.quantity is null or g.quantity = 1) and v_qty > 1 then
    v_qty := 1;
  end if;

  select coalesce(sum(quantity), 0)::int into v_others
  from public.gift_picks where gift_id = g.id and guest_id <> v.guest_id;

  if v_qty = 0 then
    delete from public.gift_picks where gift_id = g.id and guest_id = v.guest_id;
    return jsonb_build_object('ok', true, 'taken', v_others, 'mine', 0);
  end if;

  if g.quantity is not null and v_others + v_qty > g.quantity then
    return jsonb_build_object('ok', false, 'error', 'full', 'left', greatest(g.quantity - v_others, 0));
  end if;

  -- A guest keeps at most 30 different gifts, so a leaked link cannot empty the list.
  select coalesce(quantity, 0) into v_mine from public.gift_picks where gift_id = g.id and guest_id = v.guest_id;
  if coalesce(v_mine, 0) = 0
     and (select count(*) from public.gift_picks where guest_id = v.guest_id) >= 30 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  insert into public.gift_picks (gift_id, event_id, guest_id, quantity)
  values (g.id, v.event_id, v.guest_id, v_qty)
  on conflict (gift_id, guest_id) do update set quantity = excluded.quantity, picked_at = now();

  return jsonb_build_object('ok', true, 'taken', v_others + v_qty, 'mine', v_qty);
end $$;

revoke all on function public.gifts_by_token(text) from public;
revoke all on function public.pick_gift(text, uuid, int) from public;
grant execute on function public.gifts_by_token(text) to anon, authenticated;
grant execute on function public.pick_gift(text, uuid, int) to anon, authenticated;
