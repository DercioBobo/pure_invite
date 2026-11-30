// The host's gift list in the account. Runs as the signed-in host: row-level security
// limits every call to their own events.
import type { HostGift } from "./gifts";
import { createClient } from "./supabase/client";

const db = () => createClient();

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "erro desconhecido"}`);
}

/** How many gifts the event's list has (0 = no list yet). */
export async function countGifts(eventId: string): Promise<number> {
  const { count, error } = await db().from("gifts").select("id", { count: "exact", head: true }).eq("event_id", eventId);
  if (error) fail("Não foi possível ler a lista de presentes", error);
  return count ?? 0;
}

/** The list with who gives what. */
export async function loadGifts(eventId: string): Promise<{ eventName: string; gifts: HostGift[] } | null> {
  const supabase = db();
  const [event, gifts, picks, guests] = await Promise.all([
    supabase.from("events").select("name").eq("id", eventId).maybeSingle(),
    supabase.from("gifts").select("id, name, note, url, quantity, sort_order").eq("event_id", eventId).order("sort_order").order("created_at"),
    supabase.from("gift_picks").select("gift_id, guest_id, quantity, picked_at").eq("event_id", eventId).order("picked_at"),
    supabase.from("guests").select("id, display_name").eq("event_id", eventId),
  ]);
  if (event.error) fail("Não foi possível ler o evento", event.error);
  if (!event.data) return null;
  if (gifts.error) fail("Não foi possível ler a lista de presentes", gifts.error);
  if (picks.error) fail("Não foi possível ler quem escolheu", picks.error);
  const names = new Map((guests.data ?? []).map((g) => [g.id, g.display_name]));
  return {
    eventName: event.data.name,
    gifts: (gifts.data ?? []).map((g) => ({
      ...g,
      picks: (picks.data ?? [])
        .filter((p) => p.gift_id === g.id)
        .map((p) => ({ guestId: p.guest_id, name: names.get(p.guest_id) || "Convidado", quantity: p.quantity, at: p.picked_at })),
    })),
  };
}

type GiftFields = { name: string; note: string | null; url: string | null; quantity: number | null };

export async function addGift(eventId: string, row: GiftFields, sortOrder: number): Promise<void> {
  const { error } = await db().from("gifts").insert({ event_id: eventId, ...row, sort_order: sortOrder });
  if (error) fail("Não foi possível juntar o presente", error);
}

export async function updateGift(id: string, row: Partial<GiftFields> & { sort_order?: number }): Promise<void> {
  const { error } = await db().from("gifts").update(row).eq("id", id);
  if (error) fail("Não foi possível guardar o presente", error);
}

export async function deleteGift(id: string): Promise<void> {
  const { error } = await db().from("gifts").delete().eq("id", id);
  if (error) fail("Não foi possível apagar o presente", error);
}

/** Frees a gift a guest had chosen (e.g. they changed their mind by phone). */
export async function removePick(giftId: string, guestId: string): Promise<void> {
  const { error } = await db().from("gift_picks").delete().eq("gift_id", giftId).eq("guest_id", guestId);
  if (error) fail("Não foi possível tirar a escolha", error);
}
