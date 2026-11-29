// How many people one invite is for: the number in "Nr de convidados" when there is
// one, otherwise worked out from how the invite is addressed ("João e Maria" → 2).
import { parseSeats } from "./guests";

/** The column new lists get when the host adds "Válido para N pessoas". */
export const SEATS_COLUMN = "Nr de convidados";

/** A family or a group whose size the name does not say: counted as this many. */
const GROUP_DEFAULT = 2;

const MAX = 21;

/** Lowercase, no accents, single spaces; punctuation kept. */
const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Words that stand for more than one person (when they make up a part on their own or lead it). */
const GROUP_WORDS: [RegExp, number][] = [
  [/\b(casal|noivos|esposos|conjuges|srs|senhores|exmos|exmas|drs|doutores)\b/, 2],
  [/\b(familia|familias|fam)\b/, GROUP_DEFAULT],
  [/\b(filhos|filhas|netos|netas|criancas|meninos|meninas|miudos|sobrinhos|sobrinhas|irmaos|irmas|pais|avos|primos|primas|amigos|amigas|acompanhantes)\b/, 2],
  [/\b(gemeos|gemeas)\b/, 2],
];

/**
 * People an invite is for, from its name alone:
 * - "João e Maria", "João & Maria", "João, Maria e Ana", "João e Maria e Ana" → one per name
 * - "João Maria" → 1 (one person with two names)
 * - "Casal João", "Sr. e Sra. Bobo", "Os noivos" → 2
 * - "Família Bobo" → 2 (the size is not known); "Família Bobo (5)" → 5
 * - "João e esposa", "João + 1" → 2; "João + 2" → 3; "João e filhos" → 3
 * Never less than 1 nor more than 21. It is a suggestion: a number in the column wins.
 */
export function inferSeats(name: string | undefined): number {
  let s = plain(name ?? "");
  if (!s) return 1;

  // An explicit count: "Família Bobo (5)", "Família Bobo - 5 pessoas".
  const explicit = /\((\d{1,2})\)|\b(\d{1,2}) (?:pessoas|convidados|lugares)\b/.exec(s);
  if (explicit) return clamp(Number(explicit[1] ?? explicit[2]));

  // "+ 1", "+2": extra guests on top of the rest.
  let extra = 0;
  s = s.replace(/\+\s*(\d{1,2})\b/g, (_, n: string) => {
    extra += Number(n);
    return " ";
  });

  // Split into the people named: commas, "e", "&", "/", "+", "and".
  const parts = s
    .split(/\s*(?:,|;|&|\/|\+|\be\b|\band\b)\s*/)
    .map((p) => p.trim())
    .filter((p) => /[a-z]/.test(p));

  let total = 0;
  for (const part of parts) {
    const group = GROUP_WORDS.find(([re]) => re.test(part));
    total += group ? group[1] : 1;
  }
  return clamp(Math.max(1, total) + extra);
}

const clamp = (n: number) => Math.min(MAX, Math.max(1, Math.round(n) || 1));

/** People for one row: the number written in the column, or the one worked out from the name. */
export function seatsFor(row: Record<string, string>, seatsColumn: string | null, nameColumn: string | null): number {
  const written = seatsColumn ? parseSeats(row[seatsColumn]) : null;
  return written ?? inferSeats(nameColumn ? row[nameColumn] : Object.values(row).find(Boolean));
}

/** What the column accepts: a whole number from 1 to 21, or empty. "2 pessoas" → "2", "abc" → "". */
export function cleanSeats(value: string | undefined): string {
  const n = parseSeats(value);
  return n === null ? "" : String(n);
}
