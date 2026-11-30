// Lista de presentes: what the hosts would like, and who gives what.
// Rules live in the database (pick_gift); this file shapes them for the pages.

/** A gift as one guest sees it (from gifts_by_token). `quantity` null = no limit. */
export interface GuestGift {
  id: string;
  name: string;
  note: string | null;
  url: string | null;
  quantity: number | null;
  /** Taken by every guest, this one included. */
  taken: number;
  /** Taken by this guest. */
  mine: number;
}

export interface GiftsView {
  guest: { name: string };
  event: { name: string; starts_at: string | null };
  can_pick: boolean;
  gifts: GuestGift[];
}

export type PickResult =
  | { ok: true; taken: number; mine: number }
  | { ok: false; error: "invalid_link" | "closed" | "not_found" | "invalid_quantity" | "too_many" | "server" }
  | { ok: false; error: "full"; left: number };

/** How a gift is wanted: once, a number of times, or by anyone who wants to. */
export type GiftKind = "one" | "many" | "open";
export const giftKind = (g: Pick<GuestGift, "quantity">): GiftKind => (g.quantity === null ? "open" : g.quantity > 1 ? "many" : "one");

/** How many this guest may still take (their own included). Infinity when there is no limit. */
export function canTake(g: GuestGift): number {
  if (g.quantity === null) return 1;
  return Math.max(0, g.quantity - (g.taken - g.mine));
}

/** Nobody else can choose it any more. */
export const isFull = (g: GuestGift) => g.quantity !== null && g.taken >= g.quantity;

/** "Já escolhido", "Faltam 4 de 12", "3 pessoas oferecem"… */
export function giftStatus(g: GuestGift): string {
  const kind = giftKind(g);
  if (kind === "open") {
    if (g.taken === 0) return "Pode ser oferecido por várias pessoas";
    return g.taken === 1 ? "1 pessoa oferece" : `${g.taken} pessoas oferecem`;
  }
  if (kind === "one") return g.taken > 0 ? (g.mine ? "Escolhido por si" : "Já escolhido") : "Disponível";
  const left = g.quantity! - g.taken;
  if (left <= 0) return `Completo: ${g.quantity} de ${g.quantity}`;
  return g.taken === 0 ? `Pedem-se ${g.quantity}` : `Faltam ${left} de ${g.quantity}`;
}

export function pickError(r: Extract<PickResult, { ok: false }>): string {
  switch (r.error) {
    case "full":
      return r.left > 0
        ? `Entretanto outra pessoa escolheu este presente: só ${r.left === 1 ? "falta 1" : `faltam ${r.left}`}.`
        : "Entretanto outra pessoa escolheu este presente.";
    case "closed":
      return "A lista de presentes já fechou.";
    case "invalid_link":
      return "Este convite já não é válido. Peça um novo aos anfitriões.";
    case "not_found":
      return "Este presente já não está na lista.";
    case "too_many":
      return "Já escolheu muitos presentes. Desmarque algum para escolher outro.";
    default:
      return "Não foi possível guardar. Tente outra vez.";
  }
}

// ---------------------------------------------------------------- host side

/** A gift in the host's list, with who gives it. */
export interface HostGift {
  id: string;
  name: string;
  note: string | null;
  url: string | null;
  quantity: number | null;
  sort_order: number;
  picks: { guestId: string; name: string; quantity: number; at: string }[];
}

/** What the host fills in for a gift. */
export interface GiftDraft {
  name: string;
  note: string;
  url: string;
  kind: GiftKind;
  /** For "many": how many are wanted. */
  count: number;
}

export const emptyDraft = (): GiftDraft => ({ name: "", note: "", url: "", kind: "one", count: 2 });

export const draftOf = (g: HostGift): GiftDraft => ({
  name: g.name,
  note: g.note ?? "",
  url: g.url ?? "",
  kind: giftKind(g),
  count: g.quantity && g.quantity > 1 ? g.quantity : 2,
});

/** A shop link as typed: "loja.co.mz/x" → "https://loja.co.mz/x"; empty when it is not one. */
export function shopUrl(input: string): string {
  const t = input.trim();
  if (!t || /\s/.test(t)) return "";
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    return new URL(url).hostname.includes(".") ? url : "";
  } catch {
    return "";
  }
}

/** The row saved for a draft, or the reason it can't be saved. */
export function giftRow(d: GiftDraft): { name: string; note: string | null; url: string | null; quantity: number | null } | string {
  const name = d.name.trim();
  if (!name) return "Escreva o nome do presente.";
  if (name.length > 200) return "O nome é longo demais.";
  if (d.url.trim() && !shopUrl(d.url)) return "O link não parece um endereço da internet.";
  const count = Math.floor(d.count);
  if (d.kind === "many" && !(count >= 2 && count <= 999)) return "Escolha quantos (de 2 a 999).";
  return {
    name,
    note: d.note.trim().slice(0, 500) || null,
    url: shopUrl(d.url) || null,
    quantity: d.kind === "open" ? null : d.kind === "many" ? count : 1,
  };
}

/** How many are taken in the host's view. */
export const hostTaken = (g: HostGift) => g.picks.reduce((s, p) => s + p.quantity, 0);
