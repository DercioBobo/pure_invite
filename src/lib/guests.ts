import * as XLSX from "xlsx";
import { mapUrl } from "./maps";
import { waUrl } from "./whatsapp";
import { LINK_COLUMN } from "./qr";
import type { Field } from "./types";

/** Raw cells as imported, before deciding whether the first row is a header. */
export type RawTable = string[][];

export interface GuestList {
  columns: string[];
  rows: Record<string, string>[];
  /** Stable id per row (same order as rows): keeps a guest's personal link when the list is edited. */
  ids: string[];
}

export const newGuestId = () => crypto.randomUUID();

/** Lists saved before ids existed get them now. */
export function withIds(list: Omit<GuestList, "ids"> & { ids?: string[] }): GuestList {
  const ids = list.ids && list.ids.length === list.rows.length ? list.ids : list.rows.map(() => newGuestId());
  return { ...list, ids };
}

const MAX_ROWS = 5000;

const clean = (v: unknown) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());

/** Lowercase, no accents, letters/digits only: "Nº Mesa" → "nmesa". */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

// ---------------------------------------------------------------- parsing

/** Minimal RFC 4180 parser: quoted fields, "" escapes, newlines inside quotes. */
export function parseDelimited(text: string, sep: string): RawTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map(clean));
}

/** Text pasted from Excel/Google Sheets (tabs) or a CSV with ; or , separators. */
export function parseText(text: string): RawTable {
  const head = text.replace(/^﻿/, "").split(/\r?\n/).slice(0, 10).join("\n");
  const count = (c: string) => head.split(c).length - 1;
  const sep = count("\t") > 0 ? "\t" : count(";") > count(",") ? ";" : ",";
  return parseDelimited(text.replace(/^﻿/, ""), sep);
}

/** Excel saves CSV as Windows-1252 in Portuguese locales; try UTF-8 first. */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function parseFile(bytes: Uint8Array): RawTable {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // .xlsx / .ods
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0; // .xls
  if (isZip || isOle) {
    const wb = XLSX.read(bytes, { type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) throw new Error("O ficheiro Excel não tem folhas.");
    const table = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: "" });
    return table.map((r) => r.map(clean));
  }
  return parseText(decodeText(bytes));
}

// ---------------------------------------------------------------- building

const HEADER_WORDS = [
  "nome", "name", "convidado", "convidados", "guest", "apelido", "mesa", "table",
  "email", "telefone", "telemovel", "celular", "phone", "whatsapp", "grupo", "mensagem", "titulo",
];

/** Guess whether the first row holds column names. */
export function guessHasHeader(raw: RawTable): boolean {
  const first = raw.find((r) => r.some((c) => c !== ""));
  if (!first) return false;
  const cells = first.filter((c) => c !== "");
  if (cells.some((c) => HEADER_WORDS.some((w) => normalize(c).startsWith(w)))) return true;
  // Several distinct, non-numeric labels also look like a header.
  return cells.length > 1 && new Set(cells).size === cells.length && cells.every((c) => !/^\d/.test(c));
}

export function buildGuests(raw: RawTable, hasHeader: boolean): GuestList {
  const nonEmpty = raw.filter((r) => r.some((c) => c !== ""));
  const width = Math.max(0, ...nonEmpty.map((r) => r.length));
  const header = hasHeader ? (nonEmpty[0] ?? []) : [];
  const body = (hasHeader ? nonEmpty.slice(1) : nonEmpty).slice(0, MAX_ROWS);

  const keep: number[] = [];
  for (let i = 0; i < width; i++) {
    if (header[i] || body.some((r) => (r[i] ?? "") !== "")) keep.push(i);
  }

  const seen = new Map<string, number>();
  const columns = keep.map((i, n) => {
    const base = header[i] || (keep.length === 1 && !hasHeader ? "Nome" : `Coluna ${n + 1}`);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count > 1 ? `${base} (${count})` : base;
  });

  const rows = body.map((r) => Object.fromEntries(keep.map((i, n) => [columns[n], r[i] ?? ""])));
  return { columns, rows, ids: rows.map(() => newGuestId()) };
}

export function tooManyRows(raw: RawTable, hasHeader: boolean): boolean {
  return raw.filter((r) => r.some((c) => c !== "")).length - (hasHeader ? 1 : 0) > MAX_ROWS;
}

// ---------------------------------------------------------------- mapping

const SYNONYMS = [
  ["nome", "name", "convidado", "convidados", "guest", "nomecompleto", "fullname", "nomes"],
  ["mesa", "table", "nmesa", "numeromesa", "mesas"],
  ["email", "correio", "mail"],
  ["telefone", "telemovel", "celular", "phone", "whatsapp", "contacto", "contato"],
  ["mensagem", "message", "nota", "dedicatoria"],
  ["titulo", "title", "tratamento"],
  [
    "nrdeconvidados", "nrconvidados", "ndeconvidados", "nconvidados", "numerodeconvidados", "numeroconvidados", "qtdconvidados",
    "pessoas", "npessoas", "ndepessoas", "nrdepessoas", "numeropessoas", "numerodepessoas", "lugares", "nlugares", "people", "seats", "validopara",
  ],
];

/** The column with how many people each invite is for ("Nr de convidados", "Pessoas", "Lugares"…), if any. */
export function seatsColumn(columns: string[]): string | null {
  const group = SYNONYMS.find((g) => g[0] === "nrdeconvidados")!;
  return (
    columns.find((c) => group.includes(normalize(c))) ??
    columns.find((c) => /pessoas|lugares|^(nr|n|no|num|numero|qtd|quantidade)(de)?convidados$/.test(normalize(c))) ??
    null
  );
}

/** "2", "2 pessoas", "Válido para 3" → the number of people (1–21); anything else → null. */
export function parseSeats(value: string | undefined): number | null {
  const m = /\d+/.exec(value ?? "");
  if (!m) return null;
  const n = Number(m[0]);
  return n >= 1 && n <= 21 ? n : null;
}

/** Suggests the guest-list column that best matches a field's name. */
export function suggestColumn(fieldLabel: string, columns: string[]): string | null {
  const label = normalize(fieldLabel);
  if (!label) return null;
  const exact = columns.find((c) => normalize(c) === label);
  if (exact) return exact;
  const group = SYNONYMS.find((g) => g.includes(label));
  if (group) {
    const hit = columns.find((c) => group.includes(normalize(c)));
    if (hit) return hit;
  }
  return columns.find((c) => normalize(c).includes(label) || (normalize(c) && label.includes(normalize(c)))) ?? null;
}

/** Whether an element appears on this guest's invite (see Field.showIf). Always true without a guest. */
export function fieldShows(field: Field, row: Record<string, string> | null): boolean {
  const c = field.showIf;
  if (!c || !c.column || !row) return true;
  const v = (row[c.column] ?? "").trim();
  if (!c.value.trim()) return v !== "";
  return normalize(v) === normalize(c.value);
}

/** The elements drawn on one guest's invite. */
export const fieldsFor = (fields: Field[], row: Record<string, string> | null) => fields.filter((f) => fieldShows(f, row));

/** The text a field shows for one guest: their cell if mapped, otherwise the field's own text. */
export function fieldValue(field: Field, row: Record<string, string> | null): string {
  if (field.kind === "qr") return row?.[LINK_COLUMN] ?? "";
  if (field.kind === "image") return "";
  if (ownText(field)) return field.text;
  if (field.column && row) return row[field.column] ?? "";
  return field.text;
}

/** Link, Local, WhatsApp, custom links and the gift list: their own text, with a link behind it (never a column). */
export const ownText = (f: Pick<Field, "link" | "map" | "whatsapp" | "href">) => !!(f.link || f.map !== undefined || f.whatsapp || f.href !== undefined);

/** A custom link as typed: "noivos.co.mz/fotos" → "https://noivos.co.mz/fotos". Empty when it is not a web address. */
export function customUrl(input: string | undefined): string {
  const t = (input ?? "").trim();
  if (!t || /\s/.test(t)) return "";
  const url = /^https?:\/\//i.test(t) ? t : /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(t) ? `https://${t}` : "";
  try {
    return url && new URL(url).hostname.includes(".") ? url : "";
  } catch {
    return "";
  }
}

/** The page of the gift list for one guest: their personal link + /presentes. */
export const giftsUrl = (link: string | undefined) => (link ? `${link.replace(/\/+$/, "")}/presentes` : "");

/** Where a "Link" element's URL is kept in the values of one invite. */
export const linkKey = (id: string) => `${id}:link`;

export function valuesFor(fields: Field[], row: Record<string, string> | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    out[f.id] = fieldValue(f, row);
    if (f.link === "gifts") out[linkKey(f.id)] = giftsUrl(row?.[LINK_COLUMN]);
    else if (f.link) out[linkKey(f.id)] = row?.[LINK_COLUMN] ?? "";
    else if (f.href !== undefined) out[linkKey(f.id)] = customUrl(f.href);
    else if (f.map !== undefined) out[linkKey(f.id)] = mapUrl(f.map);
    else if (f.whatsapp) out[linkKey(f.id)] = waUrl(f.whatsapp, row);
  }
  return out;
}

// ---------------------------------------------------------------- file names

const ILLEGAL = /[\\/:*?"<>|\u0000-\u001f]/g;

/**
 * "{Nome} - Mesa {Mesa}" → "Maria Machava - Mesa 4.pdf".
 * Tokens are column names; {n} is the guest's number. Names are made unique.
 */
export function fileNames(pattern: string, rows: Record<string, string>[]): string[] {
  const used = new Map<string, number>();
  const pad = String(rows.length).length;
  return rows.map((row, i) => {
    const n = String(i + 1).padStart(pad, "0");
    let name = pattern
      .replace(/\{([^}]+)\}/g, (_, key: string) => (key === "n" ? n : (row[key] ?? "")))
      .replace(ILLEGAL, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^[.\s-]+|[.\s-]+$/g, "")
      .slice(0, 100);
    if (!name) name = `convite-${n}`;
    const key = name.toLowerCase();
    const count = (used.get(key) ?? 0) + 1;
    used.set(key, count);
    return `${count > 1 ? `${name} (${count})` : name}.pdf`;
  });
}

// ---------------------------------------------------------------- importing into a list

/** Where one column of an imported table goes. */
export type ColumnTarget = { kind: "existing"; column: string } | { kind: "new"; name: string } | { kind: "skip" };

export interface ImportPlan {
  /** Titles of the imported columns (or "Coluna 1"… when there is no title row). */
  headers: string[];
  /** The imported rows, without the title row. */
  rows: string[][];
  /** Suggested destination for each imported column. */
  targets: ColumnTarget[];
}

/**
 * Reads an imported table and suggests where each column goes in the current list:
 * a column with the same meaning ("Telemóvel" → "Telefone"), the name column for a
 * single list of names, or a new column.
 */
export function planImport(raw: RawTable, hasHeader: boolean, existing: GuestList | null, nameColumn: string | null): ImportPlan {
  const nonEmpty = raw.filter((r) => r.some((c) => c !== ""));
  const width = Math.max(0, ...nonEmpty.map((r) => r.length));
  const titleRow = hasHeader ? (nonEmpty[0] ?? []) : [];
  const body = (hasHeader ? nonEmpty.slice(1) : nonEmpty).slice(0, MAX_ROWS);

  // Drop columns with neither a title nor any value.
  const keep: number[] = [];
  for (let i = 0; i < width; i++) if (titleRow[i] || body.some((r) => (r[i] ?? "") !== "")) keep.push(i);

  const headers = keep.map((i, n) => titleRow[i] || (keep.length === 1 ? "Nome" : `Coluna ${n + 1}`));
  const rows = body.map((r) => keep.map((i) => r[i] ?? ""));
  const columns = existing?.columns ?? [];
  const used = new Set<string>();

  const targets = headers.map((h, n): ColumnTarget => {
    let match = columns.find((c) => normalize(c) === normalize(h)) ?? suggestColumn(h, columns);
    if (!match && keep.length === 1 && !hasHeader && nameColumn && columns.includes(nameColumn)) match = nameColumn;
    if (!match && n === 0 && !hasHeader && nameColumn && columns.includes(nameColumn)) match = nameColumn;
    if (match && !used.has(match)) {
      used.add(match);
      return { kind: "existing", column: match };
    }
    return { kind: "new", name: h };
  });
  return { headers, rows, targets };
}

/** Adds (or, with mode "replace", replaces) guests from an import plan. */
export function applyImport(
  existing: GuestList | null,
  plan: ImportPlan,
  opts: { mode: "append" | "replace"; nameColumn: string | null; skipDuplicates: boolean },
): { list: GuestList; added: number; duplicates: number } {
  const base: GuestList = opts.mode === "replace" || !existing ? { columns: [], rows: [], ids: [] } : existing;
  const columns = [...base.columns];

  // Resolve each imported column to a column name in the result.
  const dest = plan.targets.map((t) => {
    if (t.kind === "skip") return null;
    if (t.kind === "existing" && columns.includes(t.column)) return t.column;
    let name = (t.kind === "new" ? t.name : t.column).trim() || "Coluna";
    for (let n = 2; columns.includes(name); n++) name = `${(t.kind === "new" ? t.name : t.column).trim() || "Coluna"} (${n})`;
    columns.push(name);
    return name;
  });
  // A new list always has a table column, ready for the seating plan.
  if (base.columns.length === 0 && columns.length > 0 && !columns.some((c) => /mesa|table/.test(normalize(c)))) columns.push("Mesa");

  const nameCol =
    (opts.nameColumn && columns.includes(opts.nameColumn) ? opts.nameColumn : null) ?? suggestColumn("Nome", columns) ?? dest.find(Boolean) ?? null;
  const seen = new Set(nameCol ? base.rows.map((r) => normalize(r[nameCol] ?? "")).filter(Boolean) : []);
  const blank = Object.fromEntries(columns.map((c) => [c, ""]));

  const rows = base.rows.map((r) => ({ ...blank, ...r }));
  const ids = [...base.ids];
  let added = 0;
  let duplicates = 0;
  for (const r of plan.rows) {
    if (rows.length >= MAX_ROWS) break;
    const row: Record<string, string> = { ...blank };
    dest.forEach((c, i) => c && (row[c] = r[i] ?? ""));
    if (!Object.values(row).some(Boolean)) continue;
    const key = nameCol ? normalize(row[nameCol] ?? "") : "";
    if (opts.skipDuplicates && key && seen.has(key)) {
      duplicates++;
      continue;
    }
    if (key) seen.add(key);
    rows.push(row);
    ids.push(newGuestId());
    added++;
  }
  return { list: { columns, rows, ids }, added, duplicates };
}

/** How many imported rows already exist in the list (same name, ignoring accents and case). */
export function countDuplicates(existing: GuestList | null, plan: ImportPlan, nameColumn: string | null): number {
  if (!existing || !nameColumn) return 0;
  const i = plan.targets.findIndex((t) => t.kind === "existing" && t.column === nameColumn);
  if (i < 0) return 0;
  const have = new Set(existing.rows.map((r) => normalize(r[nameColumn] ?? "")).filter(Boolean));
  return plan.rows.filter((r) => have.has(normalize(r[i] ?? ""))).length;
}
