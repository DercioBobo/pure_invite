// Tables ("mesas"): grouping the guest list by table, and the table plan as PDF or Excel.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import * as XLSX from "xlsx";
import { fontkit } from "./fontkit";
import { normalize, seatsColumn, suggestColumn, type GuestList } from "./guests";
import { seatsFor } from "./people";
import { LINK_COLUMN } from "./qr";

type PdfLibFontkit = Parameters<PDFDocument["registerFontkit"]>[0];

/** The column every new list starts with, next to the name. */
export const TABLE_COLUMN = "Mesa";

/** The column that holds each guest's table ("Mesa", "Nº Mesa", "Table"…), if any. */
export function tableColumn(columns: string[]): string | null {
  const cols = columns.filter((c) => c !== LINK_COLUMN);
  const hit = suggestColumn(TABLE_COLUMN, cols);
  if (hit && /mesa|table/.test(normalize(hit))) return hit;
  return cols.find((c) => /mesa|table/.test(normalize(c))) ?? null;
}

const NO_TABLE = "";

/** "4", "Mesa 4", "mesa nº 4" are the same table; "Mesa das Rosas" stays as it is. */
export function tableKey(value: string | undefined): string {
  const v = (value ?? "").replace(/\s+/g, " ").trim();
  if (!v) return NO_TABLE;
  const m = /^(?:mesa|table)?\s*(?:n\.?\s*[ºo°]?\.?\s*)?(\d+)\s*([a-z]?)$/i.exec(v);
  if (m) return `#${Number(m[1])}${m[2].toLowerCase()}`;
  return normalize(v) || v.toLowerCase();
}

/** How a table is called on screen and on paper: "Mesa 4", "Mesa das Rosas", "Sem mesa". */
export function tableLabel(value: string | undefined): string {
  const key = tableKey(value);
  if (key === NO_TABLE) return "Sem mesa";
  if (key.startsWith("#")) return `Mesa ${key.slice(1).toUpperCase()}`;
  return (value ?? "").replace(/\s+/g, " ").trim();
}

/** The value written in the cell when a guest is put at a table from a filter ("4", not "Mesa 4"). */
export function tableCellValue(value: string | undefined): string {
  const key = tableKey(value);
  return key.startsWith("#") ? key.slice(1).toUpperCase() : (value ?? "").replace(/\s+/g, " ").trim();
}

export interface TableGroup {
  key: string;
  label: string;
  /** What goes in a guest's cell to sit them here ("4", "Noivos"). */
  value: string;
  /** Indexes into list.rows, in list order. Empty for a table that is only on the room plan. */
  rows: number[];
}

const collator = new Intl.Collator("pt", { numeric: true, sensitivity: "base" });

/**
 * Tables in a natural order: numbered first (1, 2, 10), then named, then the guests without a table.
 * `extra` adds tables nobody sits at yet (the ones drawn on the room plan).
 */
export function groupByTable(list: GuestList | null, column: string | null, extra: (string | undefined)[] = []): TableGroup[] {
  if (!list || !column) return [];
  const groups = new Map<string, TableGroup>();
  list.rows.forEach((r, i) => {
    const key = tableKey(r[column]);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, label: tableLabel(r[column]), value: tableCellValue(r[column]), rows: [] }));
    g.rows.push(i);
  });
  for (const t of extra) {
    const key = tableKey(t);
    if (key !== NO_TABLE && !groups.has(key)) groups.set(key, { key, label: tableLabel(t), value: tableCellValue(t), rows: [] });
  }
  const rank = (g: TableGroup) => (g.key === NO_TABLE ? 2 : g.key.startsWith("#") ? 0 : 1);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || collator.compare(a.label, b.label));
}

/**
 * People at a table when the list has a "Nr de convidados" column (an invite without a
 * number counts from its name: "João e Maria" is 2). Null when there is no such column.
 */
export function peopleIn(list: GuestList, rows: number[], nameColumn: string | null): number | null {
  const col = seatsColumn(list.columns);
  if (!col) return null;
  return rows.reduce((sum, i) => sum + seatsFor(list.rows[i], col, nameColumn), 0);
}

const byName = (list: GuestList, nameColumn: string) => (a: number, b: number) =>
  collator.compare(list.rows[a][nameColumn] ?? "", list.rows[b][nameColumn] ?? "");

// ---------------------------------------------------------------- Excel

/** The guest list ordered by table, plus a summary sheet with one line per table. */
export function seatingWorkbook(list: GuestList, nameColumn: string, column: string): Uint8Array {
  const groups = groupByTable(list, column);
  const others = list.columns.filter((c) => c !== nameColumn && c !== column && c !== LINK_COLUMN);
  const header = ["Mesa", nameColumn, ...others];
  const lines: string[][] = [header];
  for (const g of groups) {
    for (const i of [...g.rows].sort(byName(list, nameColumn))) {
      const r = list.rows[i];
      lines.push([g.key === NO_TABLE ? "" : g.label, r[nameColumn] ?? "", ...others.map((c) => r[c] ?? "")].map(safeCell));
    }
  }
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(lines);
  sheet["!cols"] = [{ wch: 18 }, { wch: 32 }, ...others.map(() => ({ wch: 20 }))];
  sheet["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: lines.length - 1, c: header.length - 1 } }) };
  XLSX.utils.book_append_sheet(wb, sheet, "Por mesa");

  const hasPeople = peopleIn(list, [], nameColumn) !== null;
  const namesOf = (g: TableGroup) => [...g.rows].sort(byName(list, nameColumn)).map((i) => list.rows[i][nameColumn] ?? "").filter(Boolean).join(", ");
  const all = list.rows.map((_, i) => i);
  const summary = [
    hasPeople ? ["Mesa", "Convites", "Pessoas", "Nomes"] : ["Mesa", "Convidados", "Nomes"],
    ...groups.map((g) => (hasPeople ? [g.label, g.rows.length, peopleIn(list, g.rows, nameColumn)!, namesOf(g)] : [g.label, g.rows.length, namesOf(g)])),
    [],
    hasPeople ? ["Total", list.rows.length, peopleIn(list, all, nameColumn)!, ""] : ["Total", list.rows.length, ""],
  ].map((r) => r.map((c) => (typeof c === "string" ? safeCell(c) : c)));
  const sum = XLSX.utils.aoa_to_sheet(summary);
  sum["!cols"] = hasPeople ? [{ wch: 18 }, { wch: 10 }, { wch: 10 }, { wch: 100 }] : [{ wch: 18 }, { wch: 12 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(wb, sum, "Resumo das mesas");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

/** Keeps a guest's text from being read as a formula by Excel. */
const safeCell = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

// ---------------------------------------------------------------- PDF

export type SeatingLayout = "list" | "cards";

export interface SeatingFonts {
  /** Titles and table names (a classic serif). */
  heading: Uint8Array;
  /** Guest names. */
  body: Uint8Array;
}

const MM = 72 / 25.4;
const INK = rgb(0.169, 0.129, 0.149);
const MUTED = rgb(0.486, 0.439, 0.459);
const ACCENT = rgb(0.482, 0.129, 0.259);
const RULE = rgb(0.906, 0.878, 0.863);

function fit(font: PDFFont, text: string, size: number, max: number): string {
  if (font.widthOfTextAtSize(text, size) <= max) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * A table name in the serif with its numbers in the sans: the serif's old-style
 * figures make "Mesa 1" read like "Mesa l".
 */
function mixedRuns(serif: PDFFont, sans: PDFFont, text: string, size: number) {
  return text
    .split(/(\d+)/)
    .filter(Boolean)
    .map((t) => {
      const font = /^\d+$/.test(t) ? sans : serif;
      const s = font === sans ? size * 0.92 : size;
      return { t, font, s, w: font.widthOfTextAtSize(t, s) };
    });
}

function drawMixed(page: PDFPage, serif: PDFFont, sans: PDFFont, text: string, o: { x: number; y: number; size: number; color: ReturnType<typeof rgb> }) {
  let x = o.x;
  for (const r of mixedRuns(serif, sans, text, o.size)) {
    page.drawText(r.t, { x, y: o.y, size: r.s, font: r.font, color: o.color });
    x += r.w;
  }
}

const mixedWidth = (serif: PDFFont, sans: PDFFont, text: string, size: number) =>
  mixedRuns(serif, sans, text, size).reduce((a, r) => a + r.w, 0);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The table plan, ready to print.
 * - "list": every table with its guests, flowing in two columns on A4 (for the organisers and the venue).
 * - "cards": one A5 page per table, to place on the table itself. Guests without a table are left out.
 */
export async function seatingPdf(
  list: GuestList,
  nameColumn: string,
  column: string,
  opts: { layout: SeatingLayout; title: string; fonts: SeatingFonts },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit as unknown as PdfLibFontkit);
  const heading = await doc.embedFont(opts.fonts.heading, { subset: true });
  const body = await doc.embedFont(opts.fonts.body, { subset: true });
  const title = opts.title.trim() || "Plano de mesas";
  doc.setTitle(`${title} – Plano de mesas`);
  doc.setLanguage("pt-MZ");

  const groups = groupByTable(list, column).filter((g) => opts.layout === "list" || g.key !== NO_TABLE);
  const names = (g: TableGroup) =>
    [...g.rows]
      .sort(byName(list, nameColumn))
      .map((i) => (list.rows[i][nameColumn] ?? "").trim())
      .filter(Boolean);

  if (opts.layout === "cards") {
    const [W, H] = [148 * MM, 210 * MM];
    for (const g of groups) {
      const page = doc.addPage([W, H]);
      const center = (font: PDFFont, text: string, size: number, y: number, color = INK) => {
        const t = fit(font, text, size, W - 28 * MM);
        page.drawText(t, { x: (W - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
      };
      center(body, title, 9, H - 22 * MM, MUTED);
      const big = g.label.length > 14 ? 30 : 44;
      const label = fit(heading, g.label, big, W - 28 * MM);
      drawMixed(page, heading, body, label, { x: (W - mixedWidth(heading, body, label, big)) / 2, y: H - 50 * MM, size: big, color: ACCENT });
      page.drawLine({ start: { x: W / 2 - 14 * MM, y: H - 58 * MM }, end: { x: W / 2 + 14 * MM, y: H - 58 * MM }, thickness: 0.6, color: ACCENT });
      const ns = names(g);
      const room = H - 72 * MM - 20 * MM;
      const size = Math.max(8, Math.min(14, room / Math.max(1, ns.length) / 1.6));
      const lh = size * 1.6;
      ns.forEach((n, k) => center(body, n, size, H - 72 * MM - k * lh));
      const people = peopleIn(list, g.rows, nameColumn);
      center(
        body,
        people === null ? plural(ns.length, "convidado", "convidados") : `${plural(ns.length, "convite", "convites")}, ${plural(people, "pessoa", "pessoas")}`,
        8,
        14 * MM,
        MUTED,
      );
    }
    if (groups.length === 0) doc.addPage([W, H]);
    return doc.save();
  }

  // "list": A4, two columns.
  const [W, H] = [210 * MM, 297 * MM];
  const margin = 18 * MM;
  const gap = 10 * MM;
  const colW = (W - margin * 2 - gap) / 2;
  const NAME = 10.5;
  const LH = 16;
  const HEAD = 30; // table heading + rule
  const AFTER = 14; // space after a table
  const tablesCount = groups.filter((g) => g.key !== NO_TABLE).length;

  let page: PDFPage;
  let col = 0;
  let y = 0;
  let top = 0;
  const newPage = (first: boolean) => {
    page = doc.addPage([W, H]);
    if (first) {
      page.drawText(fit(heading, title, 22, W - margin * 2), { x: margin, y: H - margin - 18, size: 22, font: heading, color: INK });
      const total = peopleIn(list, list.rows.map((_, i) => i), nameColumn);
      const who = total === null ? plural(list.rows.length, "convidado", "convidados") : `${plural(list.rows.length, "convite", "convites")} (${plural(total, "pessoa", "pessoas")})`;
      const sub = `Plano de mesas – ${who} em ${plural(tablesCount, "mesa", "mesas")}`;
      page.drawText(sub, { x: margin, y: H - margin - 36, size: 10, font: body, color: MUTED });
      top = H - margin - 62;
    } else {
      page.drawText(fit(body, `${title} – Plano de mesas`, 8.5, W - margin * 2), { x: margin, y: H - margin + 4, size: 8.5, font: body, color: MUTED });
      top = H - margin - 14;
    }
    col = 0;
    y = top;
  };
  const nextColumn = () => {
    if (col === 0) {
      col = 1;
      y = top;
    } else newPage(false);
  };
  const x = () => margin + col * (colW + gap);
  const bottom = margin + 10;

  newPage(true);
  for (const g of groups) {
    const ns = names(g);
    const full = HEAD + ns.length * LH;
    // Keep a table together when it fits in a column; otherwise start it where at least a few names fit.
    if (y - full < bottom && (full <= top - bottom || y - (HEAD + LH * 3) < bottom)) nextColumn();
    const drawHead = (cont: boolean) => {
      const label = cont ? `${g.label} (cont.)` : g.label;
      drawMixed(page, heading, body, fit(heading, label, 13, colW - 60), { x: x(), y: y - 13, size: 13, color: g.key === NO_TABLE ? MUTED : ACCENT });
      const people = peopleIn(list, g.rows, nameColumn);
      const count = people === null ? String(ns.length) : plural(people, "pessoa", "pessoas");
      page.drawText(count, { x: x() + colW - body.widthOfTextAtSize(count, 9), y: y - 12, size: 9, font: body, color: MUTED });
      page.drawLine({ start: { x: x(), y: y - 19 }, end: { x: x() + colW, y: y - 19 }, thickness: 0.5, color: RULE });
      y -= HEAD;
    };
    drawHead(false);
    ns.forEach((n, k) => {
      if (y - LH < bottom) {
        nextColumn();
        drawHead(true);
      }
      const num = `${k + 1}`;
      page.drawText(num, { x: x() + 12 - body.widthOfTextAtSize(num, 8), y: y - 11, size: 8, font: body, color: MUTED });
      page.drawText(fit(body, n, NAME, colW - 20), { x: x() + 20, y: y - 11, size: NAME, font: body, color: INK });
      y -= LH;
    });
    y -= AFTER;
  }
  return doc.save();
}
