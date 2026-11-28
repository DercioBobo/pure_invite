// The host's view of answers: loading, counting, exporting.
import * as XLSX from "xlsx";
import { normalize } from "./guests";
import type { Response } from "./rsvp";
import { createClient } from "./supabase/client";

const PAGE = 1000;

export interface GuestRow {
  id: string;
  name: string;
  data: Record<string, string>;
  sortOrder: number;
  openedAt: string | null;
  hasInvite: boolean;
  response: Response | null;
  companions: number;
  dietary: string | null;
  message: string | null;
  respondedAt: string | null;
  source: "guest" | "host" | null;
}

export interface DashboardData {
  event: { id: string; name: string; starts_at: string | null; rsvp_deadline: string | null; guest_columns: string[] };
  guests: GuestRow[];
}

export type Filter = "all" | "yes" | "maybe" | "no" | "none" | "unopened";

export interface Stats {
  invited: number;
  opened: number;
  yes: number;
  maybe: number;
  no: number;
  none: number;
  /** People coming: guests who said yes plus their companions. */
  people: number;
}

export function computeStats(guests: GuestRow[]): Stats {
  const s: Stats = { invited: guests.length, opened: 0, yes: 0, maybe: 0, no: 0, none: 0, people: 0 };
  for (const g of guests) {
    if (g.openedAt) s.opened++;
    if (!g.response) s.none++;
    else s[g.response]++;
    if (g.response === "yes") s.people += 1 + g.companions;
  }
  return s;
}

export function matches(g: GuestRow, filter: Filter, query: string): boolean {
  if (filter === "none" && g.response) return false;
  if (filter === "unopened" && (g.openedAt || g.response)) return false;
  if ((filter === "yes" || filter === "maybe" || filter === "no") && g.response !== filter) return false;
  if (!query) return true;
  const q = normalize(query);
  return normalize(g.name).includes(q) || Object.values(g.data).some((v) => normalize(v).includes(q));
}

async function paged<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return all;
}

/** Everything the dashboard shows, for one event the signed-in host owns (null if not found). */
export async function loadDashboard(eventId: string): Promise<DashboardData | null> {
  const db = createClient();
  const { data: event } = await db
    .from("events")
    .select("id, name, starts_at, rsvp_deadline, guest_columns")
    .eq("id", eventId)
    .maybeSingle();
  if (!event) return null;

  const [guests, invites, rsvps] = await Promise.all([
    paged((a, b) => db.from("guests").select("id, display_name, data, sort_order").eq("event_id", eventId).order("sort_order").range(a, b)),
    paged((a, b) => db.from("invites").select("guest_id, opened_at, status").eq("event_id", eventId).range(a, b)),
    paged((a, b) =>
      db.from("rsvps").select("guest_id, response, companions, dietary, message, responded_at, source").eq("event_id", eventId).range(a, b),
    ),
  ]);

  const inviteBy = new Map(invites.map((i) => [i.guest_id, i]));
  const rsvpBy = new Map(rsvps.map((r) => [r.guest_id, r]));
  return {
    event,
    guests: guests.map((g) => {
      const inv = inviteBy.get(g.id);
      const r = rsvpBy.get(g.id);
      return {
        id: g.id,
        name: g.display_name || "(sem nome)",
        data: (g.data ?? {}) as Record<string, string>,
        sortOrder: g.sort_order,
        openedAt: inv?.opened_at ?? null,
        hasInvite: !!inv && inv.status === "active",
        response: (r?.response as Response) ?? null,
        companions: r?.companions ?? 0,
        dietary: r?.dietary ?? null,
        message: r?.message ?? null,
        respondedAt: r?.responded_at ?? null,
        source: (r?.source as GuestRow["source"]) ?? null,
      };
    }),
  };
}

/** The host records an answer by hand (e.g. after a phone call). */
export async function setAnswer(eventId: string, guestId: string, response: Response | null, companions = 0) {
  const db = createClient();
  if (!response) {
    const { error } = await db.from("rsvps").delete().eq("guest_id", guestId);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await db
    .from("rsvps")
    .upsert(
      { event_id: eventId, guest_id: guestId, response, companions: response === "yes" ? companions : 0, source: "host", responded_at: new Date().toISOString() },
      { onConflict: "guest_id" },
    );
  if (error) throw new Error(error.message);
}

/** Gives a guest a new link (the old one stops working). Returns the new token. */
export async function replaceLink(eventId: string, guestId: string): Promise<string> {
  const res = await fetch(`/api/events/${eventId}/links/${guestId}`, { method: "POST" });
  const body = (await res.json().catch(() => ({}))) as { token?: string };
  if (!res.ok || !body.token) throw new Error("Não foi possível substituir o link.");
  return body.token;
}

// ---------------------------------------------------------------- export

/** Spreadsheet apps run cells starting with = + - @ as formulas; prefix them so they stay text. */
export function safeCell(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

const ANSWER: Record<Response, string> = { yes: "Vem", maybe: "Talvez", no: "Não vem" };
const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-PT", { timeZone: "Africa/Maputo", dateStyle: "short", timeStyle: "short" }) : "";

export function exportRows(data: DashboardData): Record<string, string | number>[] {
  const cols = data.event.guest_columns;
  return data.guests.map((g) => {
    const row: Record<string, string | number> = {};
    row["Convidado"] = safeCell(g.name);
    for (const c of cols) if (normalize(c) !== normalize("Convidado")) row[c] = safeCell(g.data[c] ?? "");
    row["Resposta"] = g.response ? ANSWER[g.response] : "Sem resposta";
    row["Acompanhantes"] = g.response === "yes" ? g.companions : 0;
    row["Total de pessoas"] = g.response === "yes" ? 1 + g.companions : 0;
    row["Restrições alimentares"] = safeCell(g.dietary ?? "");
    row["Mensagem"] = safeCell(g.message ?? "");
    row["Abriu o convite"] = fmt(g.openedAt);
    row["Respondeu em"] = fmt(g.respondedAt);
    row["Registado por"] = g.source === "host" ? "Anfitrião" : g.source === "guest" ? "Convidado" : "";
    return row;
  });
}

export function exportWorkbook(data: DashboardData): Uint8Array {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(exportRows(data));
  ws["!cols"] = Object.keys(exportRows(data)[0] ?? { Convidado: "" }).map((k) => ({ wch: Math.max(12, Math.min(40, k.length + 4)) }));
  XLSX.utils.book_append_sheet(wb, ws, "Respostas");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

// ---------------------------------------------------------------- WhatsApp

/** Finds a phone number in the guest's columns (Telefone, Telemóvel, WhatsApp…). */
export function guestPhone(data: Record<string, string>): string | null {
  for (const [k, v] of Object.entries(data)) {
    if (/^(telefone|telemovel|celular|phone|whatsapp|contacto|contato)/.test(normalize(k)) && v.trim()) return v;
  }
  return null;
}

/** wa.me link with the message already written. Mozambican numbers without a country code get +258. */
export function whatsappLink(phone: string | null, text: string): string {
  let digits = (phone ?? "").replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^8\d{8}$/.test(digits)) digits = `258${digits}`; // 84 123 4567 → 258841234567
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function inviteMessage(guestName: string, eventName: string, link: string): string {
  return `Olá ${guestName.split(/\s+/)[0]}! Está convidado(a) para ${eventName}. Veja o seu convite e confirme a presença aqui: ${link}`;
}
