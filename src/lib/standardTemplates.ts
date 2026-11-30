// The standard templates: invitation designs built into the app. The decoration (paper, frames,
// leaves, confetti) is drawn with pdf-lib as the background; every text is an element the user
// can change, move, restyle or delete, and one of them is where each guest's name goes.
// Templates the team adds later (admin area) live in the database: see remoteTemplates.ts.
import { degrees, PDFDocument, PDFPage, rgb, type RGB } from "pdf-lib";
import type { Field } from "./types";

export type TemplateCategory = "casamento" | "aniversario" | "batizado" | "corporativo" | "outro";

export const CATEGORY_LABEL: Record<TemplateCategory, string> = {
  casamento: "Casamento",
  aniversario: "Aniversário",
  batizado: "Batizado",
  corporativo: "Corporativo",
  outro: "Outro",
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as TemplateCategory[];

/** One text of a template, as a designer thinks of it: centred on `cx`, baseline `top` points from the top. */
export interface TemplateText {
  label: string;
  text: string;
  top: number;
  size: number;
  font: string;
  color: string;
  /** Extra space between letters, as a fraction of the size (0.25 = 250/1000). */
  tracking?: number;
  upper?: boolean;
  /** Box width; default 80% of the page. */
  w?: number;
  /** Centre of the box; default the middle of the page. */
  cx?: number;
  /** Where each guest's name goes. */
  name?: boolean;
  /** Writes this text from the event's details, in the template's style (null: keep `text`). */
  fill?: (e: EventParts) => string | null;
}

/** What a template can know about the event («Novo evento», or its settings). */
export interface TemplateEvent {
  /** ISO timestamp. */
  startsAt?: string | null;
  venueName?: string | null;
  address?: string | null;
}

/** The event's date in Maputo, in words, ready to be put together. */
export interface DateParts {
  weekday: string; // «Sábado»
  day: string; // «13»
  dd: string; // «13»
  month: string; // «Março»
  mm: string; // «03»
  year: string; // «2027»
  time: string; // «16h00»
}

export interface EventParts {
  date: DateParts | null;
  /** «Quinta das Acácias, Matola» */
  place: string | null;
  /** Just the venue's name (or the address when there is no name). */
  venue: string | null;
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function eventParts(e: TemplateEvent): EventParts {
  let date: DateParts | null = null;
  if (e.startsAt && !Number.isNaN(Date.parse(e.startsAt))) {
    const at = new Date(e.startsAt);
    const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-PT", { timeZone: "Africa/Maputo", ...o }).format(at);
    const [hh, min] = part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":");
    date = {
      weekday: capital(part({ weekday: "long" })),
      day: String(Number(part({ day: "numeric" }))),
      dd: part({ day: "2-digit" }),
      month: capital(part({ month: "long" })),
      mm: part({ month: "2-digit" }),
      year: part({ year: "numeric" }),
      time: `${hh}h${min}`,
    };
  }
  const venueName = e.venueName?.trim() || null;
  const address = e.address?.trim() || null;
  return { date, place: [venueName, address].filter(Boolean).join(", ") || null, venue: venueName ?? address };
}

/** A date text: written when the event has a date. */
const when = (f: (d: DateParts) => string) => (e: EventParts) => (e.date ? f(e.date) : null);
const where = (e: EventParts) => e.place;

export interface StandardTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  size: [number, number];
  /** The background: decoration only, no words. */
  background: () => Promise<Uint8Array>;
  texts: TemplateText[];
}

const A5: [number, number] = [419.53, 595.28];
const A5_LANDSCAPE: [number, number] = [595.28, 419.53];

/** The template's texts as editor elements (without ids). The name comes first, so the guest list links to it. */
export function templateFields(t: Pick<StandardTemplate, "size" | "texts">, event?: TemplateEvent | null): Omit<Field, "id">[] {
  const [W] = t.size;
  const parts = event ? eventParts(event) : null;
  const ordered = [...t.texts.filter((x) => x.name), ...t.texts.filter((x) => !x.name)];
  return ordered.map((x) => {
    const w = x.w ?? W * 0.8;
    const h = Math.round(x.size * 1.6 * 10) / 10;
    const centre = x.top - x.size * 0.3;
    return {
      kind: "text",
      label: x.label,
      text: (parts && x.fill?.(parts)) || x.text,
      column: null,
      x: Math.round(((x.cx ?? W / 2) - w / 2) * 10) / 10,
      y: Math.round((centre - h / 2) * 10) / 10,
      w,
      h,
      fontId: x.font,
      maxSize: x.size,
      minSize: Math.max(6, Math.round(x.size * 0.45)),
      color: x.color,
      align: "center",
      vAlign: "middle",
      prefix: "",
      suffix: "",
      suffixOne: "",
      uppercase: !!x.upper,
      letterSpacing: Math.round((x.tracking ?? 0) * 1000),
      fit: "shrink",
      maxLines: x.name ? 2 : 1,
      lineHeight: 1.2,
      qrBackground: true,
      fromTemplate: true,
      ...(x.name ? {} : { fixed: true }),
    };
  });
}

/** A blank page; `top` coordinates are measured from the top, like the texts. */
async function paper(size: [number, number], draw: (page: PDFPage, W: number, H: number) => void) {
  const doc = await PDFDocument.create();
  const page = doc.addPage(size);
  draw(page, size[0], size[1]);
  return doc.save();
}

const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** A dotted line where the guest's name goes. */
function nameLine(page: PDFPage, H: number, top: number, color: RGB, from: number, to: number) {
  for (let x = from; x < to; x += 6) {
    page.drawLine({ start: { x, y: H - top }, end: { x: x + 2, y: H - top }, thickness: 0.6, color });
  }
}

/** A curved twig with leaves on both sides, from (x, y) towards `angle` degrees. */
function sprig(page: PDFPage, x: number, y: number, angle: number, length: number, color: RGB, leaf = 9) {
  const rad = (angle * Math.PI) / 180;
  const steps = 6;
  let px = x;
  let py = y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const bend = Math.sin(t * Math.PI) * 0.18; // a gentle curve
    const nx = x + Math.cos(rad + bend) * length * t;
    const ny = y + Math.sin(rad + bend) * length * t;
    page.drawLine({ start: { x: px, y: py }, end: { x: nx, y: ny }, thickness: 0.9, color });
    if (i < steps) {
      const side = i % 2 ? 1 : -1;
      const a = angle + side * 48;
      const size = leaf * (1 - t * 0.35);
      const ox = Math.cos((a * Math.PI) / 180) * size * 0.9;
      const oy = Math.sin((a * Math.PI) / 180) * size * 0.9;
      page.drawEllipse({ x: nx + ox, y: ny + oy, xScale: size, yScale: size * 0.42, rotate: degrees(a), color, opacity: 0.85 });
    }
    px = nx;
    py = ny;
  }
  page.drawEllipse({ x: px + Math.cos(rad) * leaf * 0.6, y: py + Math.sin(rad) * leaf * 0.6, xScale: leaf * 0.6, yScale: leaf * 0.3, rotate: degrees(angle), color });
}

/** A small diamond, for frame corners. */
function diamond(page: PDFPage, x: number, y: number, r: number, color: RGB) {
  page.drawSvgPath(`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`, { x, y, color });
}

// ---------------------------------------------------------------- Clássico

const CL = { gold: "#b89961", ink: "#5c4533" };
const classico: StandardTemplate = {
  id: "classico",
  name: "Clássico",
  category: "casamento",
  size: A5,
  background: () =>
    paper(A5, (page, W, H) => {
      const gold = hex(CL.gold);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.99, 0.97, 0.93) });
      page.drawRectangle({ x: 20, y: 20, width: W - 40, height: H - 40, borderColor: gold, borderWidth: 1.5 });
      page.drawRectangle({ x: 26, y: 26, width: W - 52, height: H - 52, borderColor: gold, borderWidth: 0.5 });
      nameLine(page, H, 255, gold, 90, W - 90);
    }),
  texts: [
    { label: "Título", text: "Convite", top: 130, size: 56, font: "great-vibes", color: CL.gold },
    { label: "Abertura", text: "Temos o prazer de convidar", top: 185, size: 11, font: "prata", color: CL.ink, upper: true },
    { label: "Nome", text: "Maria da Conceição", top: 247, size: 28, font: "great-vibes", color: CL.ink, w: 260, name: true },
    { label: "Convite para", text: "para celebrar connosco o nosso casamento", top: 300, size: 11, font: "prata", color: CL.ink },
    { label: "Anfitriões", text: "Ana & João", top: 360, size: 40, font: "great-vibes", color: CL.gold },
    { label: "Quando", text: "Sábado, 13 de Março de 2027 · 16h00", top: 410, size: 11, font: "prata", color: CL.ink, fill: when((d) => `${d.weekday}, ${d.day} de ${d.month} de ${d.year} · ${d.time}`) },
    { label: "Onde", text: "Jardim Tunduru, Maputo", top: 428, size: 11, font: "prata", color: CL.ink, fill: where },
  ],
};

// ---------------------------------------------------------------- Botânico

const BO = { sage: "#738c6e", deep: "#3d4f3d" };
const botanico: StandardTemplate = {
  id: "botanico",
  name: "Botânico",
  category: "casamento",
  size: A5,
  background: () =>
    paper(A5, (page, W, H) => {
      const sage = hex(BO.sage);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.97, 0.97, 0.94) });
      sprig(page, 18, H - 30, -20, 120, sage, 11);
      sprig(page, 30, H - 18, -62, 100, sage, 9);
      sprig(page, W - 18, 30, 160, 120, sage, 11);
      sprig(page, W - 30, 18, 118, 100, sage, 9);
      nameLine(page, H, 282, sage, W * 0.2, W * 0.8);
      page.drawLine({ start: { x: W / 2 - 24, y: H - 450 }, end: { x: W / 2 + 24, y: H - 450 }, thickness: 0.6, color: sage });
    }),
  texts: [
    { label: "Título", text: "Casamento", top: 120, size: 10, font: "lato", color: BO.deep, upper: true, tracking: 0.4 },
    { label: "Anfitriões", text: "Ana & João", top: 180, size: 46, font: "parisienne", color: BO.sage },
    { label: "Abertura", text: "convidam", top: 230, size: 11, font: "prata", color: BO.deep },
    { label: "Nome", text: "Maria da Conceição", top: 274, size: 28, font: "parisienne", color: BO.deep, w: 260, name: true },
    { label: "Convite para", text: "a celebrar connosco o início da nossa vida juntos", top: 326, size: 10.5, font: "prata", color: BO.deep },
    { label: "Quando", text: "Sábado · 13 · Março · 2027", top: 392, size: 9.5, font: "lato", color: BO.deep, upper: true, tracking: 0.25, fill: when((d) => `${d.weekday} · ${d.day} · ${d.month} · ${d.year}`) },
    { label: "Onde", text: "16h00 · Quinta das Acácias, Matola", top: 414, size: 10.5, font: "prata", color: BO.deep, fill: (e) => (e.date || e.place ? [e.date?.time, e.place ?? "Quinta das Acácias, Matola"].filter(Boolean).join(" · ") : null) },
  ],
};

// ---------------------------------------------------------------- Moderno

const MO = { ink: "#1a1a1a", clay: "#bd6b4d", white: "#ffffff" };
const moderno: StandardTemplate = {
  id: "moderno",
  name: "Moderno",
  category: "casamento",
  size: A5,
  background: () =>
    paper(A5, (page, W, H) => {
      const ink = hex(MO.ink);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 1, 1) });
      page.drawRectangle({ x: 0, y: H - 165, width: W, height: 165, color: hex(MO.clay) });
      nameLine(page, H, 262, ink, W * 0.2, W * 0.8);
      page.drawLine({ start: { x: 60, y: H - 352 }, end: { x: W - 60, y: H - 352 }, thickness: 0.5, color: ink });
      page.drawLine({ start: { x: 60, y: H - 420 }, end: { x: W - 60, y: H - 420 }, thickness: 0.5, color: ink });
    }),
  texts: [
    { label: "Noiva", text: "Ana", top: 70, size: 34, font: "lato-bold", color: MO.white, upper: true, tracking: 0.35 },
    { label: "E", text: "&", top: 97, size: 20, font: "prata", color: MO.white, w: 60 },
    { label: "Noivo", text: "João", top: 142, size: 34, font: "lato-bold", color: MO.white, upper: true, tracking: 0.35 },
    { label: "Abertura", text: "Temos o prazer de convidar", top: 212, size: 9, font: "lato", color: MO.ink, upper: true, tracking: 0.3 },
    { label: "Nome", text: "Maria da Conceição", top: 256, size: 22, font: "poppins-light", color: MO.ink, w: 260, name: true },
    { label: "Convite para", text: "Para o nosso casamento", top: 304, size: 9, font: "lato", color: MO.ink, upper: true, tracking: 0.3 },
    { label: "Dia", text: "Dia", top: 380, size: 8, font: "lato-bold", color: MO.clay, upper: true, tracking: 0.3, w: 90, cx: A5[0] * 0.25 },
    { label: "Data", text: "13.03.2027", top: 398, size: 11, font: "lato", color: MO.ink, w: 90, cx: A5[0] * 0.25, fill: when((d) => `${d.dd}.${d.mm}.${d.year}`) },
    { label: "Hora", text: "Hora", top: 380, size: 8, font: "lato-bold", color: MO.clay, upper: true, tracking: 0.3, w: 90 },
    { label: "Horas", text: "16h00", top: 398, size: 11, font: "lato", color: MO.ink, w: 90, fill: when((d) => d.time) },
    { label: "Local", text: "Local", top: 380, size: 8, font: "lato-bold", color: MO.clay, upper: true, tracking: 0.3, w: 90, cx: A5[0] * 0.75 },
    { label: "Cidade", text: "Maputo", top: 398, size: 11, font: "lato", color: MO.ink, w: 90, cx: A5[0] * 0.75, fill: (e) => e.venue },
  ],
};

// ---------------------------------------------------------------- Save the date

const SD = { rose: "#b56b73", ink: "#4d3d3d" };
const saveTheDate: StandardTemplate = {
  id: "save-the-date",
  name: "Save the date",
  category: "casamento",
  size: A5_LANDSCAPE,
  background: () =>
    paper(A5_LANDSCAPE, (page, W, H) => {
      const rose = hex(SD.rose);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.99, 0.95, 0.94) });
      page.drawRectangle({ x: 0, y: 0, width: 14, height: H, color: rose });
      page.drawRectangle({ x: W - 14, y: 0, width: 14, height: H, color: rose });
      nameLine(page, H, 162, rose, W * 0.3, W * 0.7);
    }),
  texts: [
    { label: "Título", text: "Save the date", top: 110, size: 54, font: "great-vibes", color: SD.rose },
    { label: "Nome", text: "Maria da Conceição", top: 156, size: 18, font: "prata", color: SD.ink, w: 280, name: true },
    { label: "Convite para", text: "Reserve esta data para o casamento de", top: 200, size: 9, font: "lato", color: SD.ink, upper: true, tracking: 0.25 },
    { label: "Anfitriões", text: "Ana & João", top: 236, size: 22, font: "prata", color: SD.ink },
    { label: "Data", text: "13 · 03 · 2027", top: 300, size: 26, font: "lato", color: SD.rose, tracking: 0.2, fill: when((d) => `${d.dd} · ${d.mm} · ${d.year}`) },
    { label: "Onde", text: "Maputo, Moçambique", top: 330, size: 9, font: "lato", color: SD.ink, upper: true, tracking: 0.3, fill: where },
    { label: "Nota", text: "O convite segue em breve", top: 372, size: 10, font: "prata", color: SD.ink },
  ],
};

// ---------------------------------------------------------------- Festa (aniversário)

const FE = { ink: "#332e4d", coral: "#f28c73" };
const festa: StandardTemplate = {
  id: "aniversario",
  name: "Festa",
  category: "aniversario",
  size: A5,
  background: () =>
    paper(A5, (page, W, H) => {
      const palette = [hex(FE.coral), rgb(0.98, 0.78, 0.35), rgb(0.45, 0.72, 0.7), rgb(0.6, 0.5, 0.82), rgb(0.95, 0.6, 0.72)];
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(1, 0.98, 0.95) });
      // Confetti along the top and bottom, the same every time (a fixed pseudo-random walk).
      let seed = 7;
      const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
      for (let i = 0; i < 70; i++) {
        const top = i % 2 === 0;
        const x = rand() * W;
        const y = top ? H - rand() * 95 : rand() * 80;
        const color = palette[i % palette.length];
        if (i % 3 === 0) page.drawRectangle({ x, y, width: 7, height: 3, rotate: degrees(rand() * 180), color });
        else page.drawCircle({ x, y, size: 2 + rand() * 3, color, opacity: 0.9 });
      }
      nameLine(page, H, 302, hex(FE.ink), W * 0.2, W * 0.8);
    }),
  texts: [
    { label: "Título", text: "Vamos celebrar", top: 150, size: 11, font: "lato-bold", color: FE.ink, upper: true, tracking: 0.4 },
    { label: "Motivo", text: "os 30 anos da Sofia", top: 205, size: 40, font: "great-vibes", color: FE.coral },
    { label: "Abertura", text: "e queremos muito que venhas", top: 250, size: 11, font: "lato", color: FE.ink },
    { label: "Nome", text: "Maria da Conceição", top: 295, size: 22, font: "pacifico", color: FE.ink, w: 260, name: true },
    { label: "Quando", text: "Sábado · 20 de Março · 15h00", top: 368, size: 9.5, font: "lato-bold", color: FE.ink, upper: true, tracking: 0.25, fill: when((d) => `${d.weekday} · ${d.day} de ${d.month} · ${d.time}`) },
    { label: "Onde", text: "Casa de praia, Costa do Sol", top: 390, size: 11, font: "lato", color: FE.ink, fill: where },
    { label: "Nota", text: "Traz boa disposição!", top: 420, size: 10, font: "lato", color: FE.ink },
  ],
};

// ---------------------------------------------------------------- Batizado

const BA = { blue: "#6b94b8", ink: "#404d61" };
const batizado: StandardTemplate = {
  id: "batizado",
  name: "Batizado",
  category: "batizado",
  size: A5,
  background: () =>
    paper(A5, (page, W, H) => {
      const blue = hex(BA.blue);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.95, 0.97, 0.99) });
      // An arch framing the text: two straight sides and a half circle on top (SVG coordinates, from the top).
      const r = (W - 100) / 2;
      const top = 60 + r;
      page.drawSvgPath(`M 50 ${H - 50} L 50 ${top} A ${r} ${r} 0 0 1 ${W - 50} ${top} L ${W - 50} ${H - 50}`, {
        x: 0,
        y: H,
        borderColor: blue,
        borderWidth: 1.2,
      });
      nameLine(page, H, 282, blue, W * 0.24, W * 0.76);
    }),
  texts: [
    { label: "Título", text: "Batizado", top: 175, size: 48, font: "parisienne", color: BA.blue, w: 290 },
    { label: "Abertura", text: "Com alegria, convidamos", top: 230, size: 11, font: "prata", color: BA.ink, w: 290 },
    { label: "Nome", text: "Maria da Conceição", top: 274, size: 26, font: "parisienne", color: BA.ink, w: 230, name: true },
    { label: "Convite para", text: "para o batizado do nosso querido", top: 326, size: 11, font: "prata", color: BA.ink, w: 290 },
    { label: "Criança", text: "Tomás", top: 372, size: 34, font: "parisienne", color: BA.blue, w: 290 },
    { label: "Quando", text: "Domingo · 6 de Junho · 10h00", top: 420, size: 9, font: "lato", color: BA.ink, upper: true, tracking: 0.25, w: 290, fill: when((d) => `${d.weekday} · ${d.day} de ${d.month} · ${d.time}`) },
    { label: "Onde", text: "Igreja de Santo António da Polana", top: 442, size: 10.5, font: "prata", color: BA.ink, w: 290, fill: where },
  ],
};

// ---------------------------------------------------------------- Noite dourada (gala)

const GA = { gold: "#d1b06b", light: "#ede6d6" };
const gala: StandardTemplate = {
  id: "gala",
  name: "Noite dourada",
  category: "corporativo",
  size: A5,
  background: () =>
    paper(A5, (page, W, H) => {
      const gold = hex(GA.gold);
      page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.08, 0.11, 0.2) });
      page.drawRectangle({ x: 22, y: 22, width: W - 44, height: H - 44, borderColor: gold, borderWidth: 1 });
      page.drawRectangle({ x: 30, y: 30, width: W - 60, height: H - 60, borderColor: gold, borderWidth: 0.4 });
      for (const [x, y] of [[22, 22], [W - 22, 22], [22, H - 22], [W - 22, H - 22]]) diamond(page, x, y, 6, gold);
      nameLine(page, H, 280, gold, W * 0.2, W * 0.8);
      diamond(page, W / 2, H - 362, 4, gold);
    }),
  texts: [
    { label: "Título", text: "Jantar de gala", top: 118, size: 10, font: "lato", color: GA.gold, upper: true, tracking: 0.45 },
    { label: "Evento", text: "Noite de Celebração", top: 178, size: 40, font: "great-vibes", color: GA.gold },
    { label: "Abertura", text: "Tem o prazer de convidar", top: 228, size: 11, font: "prata", color: GA.light },
    { label: "Nome", text: "Maria da Conceição", top: 273, size: 28, font: "great-vibes", color: GA.light, w: 260, name: true },
    { label: "Convite para", text: "para uma noite em honra dos 25 anos da empresa", top: 324, size: 10.5, font: "prata", color: GA.light },
    { label: "Quando", text: "Sexta · 10 Dezembro · 19h30", top: 400, size: 9.5, font: "lato", color: GA.gold, upper: true, tracking: 0.25, fill: when((d) => `${d.weekday} · ${d.day} ${d.month} · ${d.time}`) },
    { label: "Onde", text: "Hotel Polana, Maputo", top: 422, size: 11, font: "prata", color: GA.light, fill: where },
    { label: "Traje", text: "Traje de gala", top: 444, size: 10, font: "prata", color: GA.light },
  ],
};

export const STANDARD_TEMPLATES: StandardTemplate[] = [classico, botanico, moderno, saveTheDate, festa, batizado, gala];
