// Browser-side sync between the editor and the host's account (Supabase).
// Every call runs as the signed-in host, so row-level security limits it to their own events.
import { parseSeats, seatsColumn, withIds, type GuestList } from "./guests";
import { inferSeats } from "./people";
import { createClient } from "./supabase/client";
import type { Json } from "./supabase/database.types";
import { withFieldDefaults, type Design, type Field } from "./types";

const PAGE = 1000;

export interface EventSettings {
  allow_companions: boolean;
  max_companions: number;
  ask_dietary: boolean;
  ask_message: boolean;
}

export interface EventDetails {
  name: string;
  type: string;
  /** ISO timestamps or null. */
  starts_at: string | null;
  rsvp_deadline: string | null;
  venue_name: string | null;
  venue_address: string | null;
  map_url: string | null;
  settings: EventSettings;
}

export interface EventSummary {
  id: string;
  name: string;
  type: string;
  starts_at: string | null;
  rsvp_deadline: string | null;
  venue_name: string | null;
  updated_at: string;
}

export const DEFAULT_SETTINGS: EventSettings = {
  allow_companions: false,
  max_companions: 0,
  ask_dietary: false,
  ask_message: true,
};

const db = () => createClient();

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "erro desconhecido"}`);
}

export async function currentUserId(): Promise<string | null> {
  const { data } = await db().auth.getUser();
  return data.user?.id ?? null;
}

/** Creates an event in the account, with whatever details are already known. */
export async function createEvent(name: string, details?: Partial<EventDetails> | null): Promise<string> {
  const { settings, ...rest } = details ?? {};
  const { data, error } = await db()
    .from("events")
    .insert({
      ...rest,
      ...(settings ? { settings: { ...DEFAULT_SETTINGS, ...settings } as unknown as Json } : {}),
      name: (name.trim() || rest.name?.trim() || "O meu evento").slice(0, 200),
    })
    .select("id")
    .single();
  if (error?.message.includes("event_limit")) {
    throw new Error("A sua conta já tem 2 eventos. Apague um em «Os meus eventos» para guardar este.");
  }
  if (error || !data) fail("Não foi possível criar o evento", error);
  return data.id;
}

export async function loadEventDetails(eventId: string): Promise<EventDetails> {
  const { data, error } = await db()
    .from("events")
    .select("name, type, starts_at, rsvp_deadline, venue_name, venue_address, map_url, settings")
    .eq("id", eventId)
    .single();
  if (error || !data) fail("Não foi possível ler o evento", error);
  return { ...data, settings: { ...DEFAULT_SETTINGS, ...(data.settings as Partial<EventSettings>) } };
}

export async function saveEventDetails(eventId: string, d: EventDetails): Promise<void> {
  const { error } = await db()
    .from("events")
    .update({ ...d, settings: d.settings as unknown as Json })
    .eq("id", eventId);
  if (error) fail("Não foi possível guardar o evento", error);
}

export async function listEvents(): Promise<EventSummary[]> {
  const { data, error } = await db()
    .from("events")
    .select("id, name, type, starts_at, rsvp_deadline, venue_name, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) fail("Não foi possível listar os eventos", error);
  return data;
}

const EXT: Record<Design["kind"], string> = { pdf: "pdf", png: "png", jpg: "jpg" };
const MIME: Record<Design["kind"], string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" };

/** Uploads the design file and saves its row (size, fields). */
export async function saveDesign(eventId: string, design: Design, fields: Field[], upload: boolean): Promise<void> {
  const supabase = db();
  const userId = await currentUserId();
  if (!userId) throw new Error("Sessão terminada. Entre de novo.");
  const path = `${userId}/${eventId}/design.${EXT[design.kind]}`;
  if (upload) {
    const { error } = await supabase.storage
      .from("designs")
      .upload(path, new Blob([design.bytes.slice()], { type: MIME[design.kind] }), { upsert: true, contentType: MIME[design.kind] });
    if (error) fail("Não foi possível enviar o design", error);
  }
  const { error } = await supabase.from("designs").upsert(
    {
      event_id: eventId,
      kind: design.kind,
      storage_path: path,
      file_name: design.name.slice(0, 255),
      page_index: design.pageIndex,
      width_pt: design.widthPt,
      height_pt: design.heightPt,
      fields: fields as unknown as Json,
    },
    { onConflict: "event_id" },
  );
  if (error) fail("Não foi possível guardar o design", error);
}

/** Makes the account's guest list match the editor's: upsert by stable id, delete removed rows. */
export async function syncGuests(eventId: string, guests: GuestList, nameOf: (row: Record<string, string>, i: number) => string) {
  const supabase = db();
  // "Nr de convidados" → how many people the invite is for (limits companions on the RSVP page).
  // An empty cell counts from the name ("João e Maria" → 2), as on the invitation.
  const seatsCol = seatsColumn(guests.columns);
  const rows = guests.rows.map((row, i) => ({
    id: guests.ids[i],
    event_id: eventId,
    data: row as unknown as Json,
    display_name: nameOf(row, i).slice(0, 300),
    sort_order: i,
    seats: seatsCol ? (parseSeats(row[seatsCol]) ?? inferSeats(nameOf(row, i))) : null,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from("guests").upsert(rows.slice(i, i + 500), { onConflict: "id" });
    if (error) fail("Não foi possível guardar os convidados", error);
  }

  const keep = new Set(guests.ids);
  const stale: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("guests").select("id").eq("event_id", eventId).range(from, from + PAGE - 1);
    if (error) fail("Não foi possível ler os convidados", error);
    for (const g of data) if (!keep.has(g.id)) stale.push(g.id);
    if (data.length < PAGE) break;
  }
  for (let i = 0; i < stale.length; i += 200) {
    const { error } = await supabase.from("guests").delete().in("id", stale.slice(i, i + 200));
    if (error) fail("Não foi possível apagar convidados", error);
  }

  const { error } = await supabase.from("events").update({ guest_columns: guests.columns }).eq("id", eventId);
  if (error) fail("Não foi possível guardar as colunas", error);
}

/** Everything needed to continue an event in the editor (e.g. on another computer). */
export async function openEvent(eventId: string): Promise<{
  design: Design | null;
  fields: Field[];
  guests: GuestList | null;
}> {
  const supabase = db();
  const { data: event, error: e1 } = await supabase.from("events").select("guest_columns").eq("id", eventId).single();
  if (e1 || !event) fail("Não foi possível abrir o evento", e1);

  const { design, fields } = await loadEventDesign(eventId);

  const rows: Record<string, string>[] = [];
  const ids: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("guests")
      .select("id, data")
      .eq("event_id", eventId)
      .order("sort_order")
      .range(from, from + PAGE - 1);
    if (error) fail("Não foi possível ler os convidados", error);
    for (const g of data) {
      ids.push(g.id);
      rows.push(g.data as Record<string, string>);
    }
    if (data.length < PAGE) break;
  }
  const guests = rows.length ? withIds({ columns: event.guest_columns, rows, ids }) : null;
  return { design, fields, guests };
}

/** The event's design file and its elements (null when no design was chosen yet). */
export async function loadEventDesign(eventId: string): Promise<{ design: Design | null; fields: Field[] }> {
  const supabase = db();
  const { data: d } = await supabase.from("designs").select("*").eq("event_id", eventId).maybeSingle();
  if (!d?.storage_path) return { design: null, fields: [] };
  const { data: blob, error } = await supabase.storage.from("designs").download(d.storage_path);
  if (error || !blob) fail("Não foi possível descarregar o design", error);
  return {
    design: {
      kind: d.kind as Design["kind"],
      name: d.file_name ?? "design",
      bytes: new Uint8Array(await blob.arrayBuffer()),
      pageIndex: d.page_index,
      widthPt: Number(d.width_pt),
      heightPt: Number(d.height_pt),
    },
    fields: (d.fields as unknown as Field[]).map(withFieldDefaults),
  };
}

/** Each guest's personal link token, creating invites as needed (server derives the tokens). */
export async function fetchLinkTokens(eventId: string): Promise<Record<string, string>> {
  const res = await fetch(`/api/events/${eventId}/links`, { method: "POST" });
  const body = (await res.json().catch(() => ({}))) as { tokens?: Record<string, string>; error?: string };
  if (!res.ok || !body.tokens) {
    throw new Error(
      body.error === "not_signed_in" ? "Sessão terminada. Entre de novo." : "Não foi possível obter os links dos convidados.",
    );
  }
  return body.tokens;
}

export async function renameEvent(eventId: string, name: string): Promise<void> {
  const { error } = await db().from("events").update({ name: name.slice(0, 200) }).eq("id", eventId);
  if (error) fail("Não foi possível mudar o nome do evento", error);
}

/** Deletes an event from the account: its design file, then the event (guests, invites and answers go with it). */
export async function deleteEvent(eventId: string): Promise<void> {
  const supabase = db();
  const userId = await currentUserId();
  if (!userId) throw new Error("Sessão terminada. Entre de novo.");
  const folder = `${userId}/${eventId}`;
  const { data: files } = await supabase.storage.from("designs").list(folder);
  if (files?.length) await supabase.storage.from("designs").remove(files.map((f) => `${folder}/${f.name}`));
  const { error } = await supabase.from("events").delete().eq("id", eventId);
  if (error) fail("Não foi possível apagar o evento", error);
}
