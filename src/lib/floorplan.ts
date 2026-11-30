// The room plan ("Planta"): where the tables, the dance floor, the bar… go.
//
// It shows how the party is organised, not a measured drawing: the units are abstract
// (about a centimetre) and only keep things in proportion. Tables get their size from
// their number of chairs; everything else is sized freely. The same drawing (a list of
// paths and texts) is used on screen and in the PDF, so both always match.
import { tableKey } from "./seating";

export type TableKind = "round" | "rect" | "square" | "head";
export type ZoneKind = "dance" | "dj" | "band" | "bar" | "buffet" | "desserts" | "cake" | "gifts" | "photo" | "arch" | "entrance" | "label";
export type PlanKind = TableKind | ZoneKind;

export interface PlanItem {
  id: string;
  kind: PlanKind;
  /** Centre. */
  x: number;
  y: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** Zones: their size. Tables: not used (the size follows the chairs). */
  w: number;
  h: number;
  /** Tables: number of chairs. */
  seats?: number;
  /** Rectangular tables: one chair at each end. */
  ends?: boolean;
  /** Tables: the table in the guest list ("4", "Noivos"), matched like the Mesa column. */
  table?: string;
  /** Zones: the text shown (default: the zone's name). */
  label?: string;
}

export interface FloorPlan {
  width: number;
  height: number;
  items: PlanItem[];
}

export const ROOM_MIN = 600;
export const GRID = 10;

export const TABLES: Record<TableKind, { name: string; seats: number; min: number; max: number }> = {
  round: { name: "Mesa redonda", seats: 8, min: 2, max: 16 },
  rect: { name: "Mesa retangular", seats: 8, min: 2, max: 60 },
  square: { name: "Mesa quadrada", seats: 4, min: 4, max: 16 },
  head: { name: "Mesa de honra", seats: 6, min: 1, max: 30 },
};

export const ZONES: Record<ZoneKind, { name: string; w: number; h: number }> = {
  dance: { name: "Pista de dança", w: 500, h: 500 },
  dj: { name: "DJ", w: 220, h: 100 },
  band: { name: "Banda", w: 400, h: 250 },
  bar: { name: "Bar", w: 360, h: 80 },
  buffet: { name: "Buffet", w: 420, h: 90 },
  desserts: { name: "Sobremesas", w: 220, h: 80 },
  cake: { name: "Bolo", w: 100, h: 100 },
  gifts: { name: "Presentes", w: 220, h: 80 },
  photo: { name: "Fotografias", w: 180, h: 180 },
  arch: { name: "Arco floral", w: 240, h: 40 },
  entrance: { name: "Entrada", w: 180, h: 100 },
  label: { name: "Texto", w: 260, h: 60 },
};

export const isTable = (kind: PlanKind): kind is TableKind => kind in TABLES;
/** The hosts' table (mesa de honra): nobody from the guest list has to sit there. */
export const isHostTable = (item: Pick<PlanItem, "kind">) => item.kind === "head";

export const itemName = (item: PlanItem): string => (isTable(item.kind) ? TABLES[item.kind].name : ZONES[item.kind as ZoneKind].name);

// ---------------------------------------------------------------- geometry

const CHAIR_W = 44; // along the table edge
const CHAIR_D = 38; // away from the table
const GAP = 6;
const SPACING = 60; // per chair along a straight edge
const DEPTH = 80;

/** A chair in the table's own frame: its centre, and its turn (0 = above the table, facing down). */
export interface Chair {
  x: number;
  y: number;
  angle: number;
}

const spread = (count: number, length: number) => Array.from({ length: count }, (_, i) => (i + 0.5) * (length / count) - length / 2);

/** A table's top (circle or rectangle) and its chairs, from its kind and number of chairs. */
export function tableGeometry(item: Pick<PlanItem, "kind" | "seats" | "ends">): { shape: "circle" | "rect"; w: number; h: number; chairs: Chair[] } {
  const kind = item.kind as TableKind;
  const def = TABLES[kind];
  const n = Math.max(def.min, Math.min(def.max, Math.round(item.seats ?? def.seats)));
  const off = GAP + CHAIR_D / 2;

  if (kind === "round") {
    const d = 80 + 9 * n;
    const r = d / 2 + off;
    const chairs = Array.from({ length: n }, (_, i) => {
      const a = (360 * i) / n;
      const rad = (a * Math.PI) / 180;
      return { x: Math.sin(rad) * r, y: -Math.cos(rad) * r, angle: a };
    });
    return { shape: "circle", w: d, h: d, chairs };
  }

  if (kind === "square") {
    const per = [0, 1, 2, 3].map((k) => Math.floor(n / 4) + (k < n % 4 ? 1 : 0)); // top, right, bottom, left
    const side = Math.max(100, Math.max(...per) * SPACING + 30);
    const h = side / 2 + off;
    const chairs = [
      ...spread(per[0], side).map((x) => ({ x, y: -h, angle: 0 })),
      ...spread(per[1], side).map((y) => ({ x: h, y, angle: 90 })),
      ...spread(per[2], side).map((x) => ({ x: -x, y: h, angle: 180 })),
      ...spread(per[3], side).map((y) => ({ x: -h, y: -y, angle: 270 })),
    ];
    return { shape: "rect", w: side, h: side, chairs };
  }

  if (kind === "head") {
    const L = n * SPACING + 30;
    const D = 70;
    return { shape: "rect", w: L, h: D, chairs: spread(n, L).map((x) => ({ x, y: -(D / 2 + off), angle: 0 })) };
  }

  // Rectangular: chairs on both long sides, and one at each end when asked (and there are enough).
  const ends = !!item.ends && n >= 4;
  const side = ends ? n - 2 : n;
  const top = Math.ceil(side / 2);
  const bottom = side - top;
  const L = Math.max(1, top) * SPACING + 30;
  const chairs = [
    ...spread(top, L).map((x) => ({ x, y: -(DEPTH / 2 + off), angle: 0 })),
    ...spread(bottom, L).map((x) => ({ x, y: DEPTH / 2 + off, angle: 180 })),
    ...(ends
      ? [
          { x: L / 2 + off, y: 0, angle: 90 },
          { x: -(L / 2 + off), y: 0, angle: 270 },
        ]
      : []),
  ];
  return { shape: "rect", w: L, h: DEPTH, chairs };
}

/** Size of the table top or the zone, before turning. */
export function bodySize(item: PlanItem): { w: number; h: number } {
  if (isTable(item.kind)) {
    const g = tableGeometry(item);
    return { w: g.w, h: g.h };
  }
  return { w: item.w, h: item.h };
}

/** Size including the chairs, before turning. */
export function outerSize(item: PlanItem): { w: number; h: number } {
  if (!isTable(item.kind)) return { w: item.w, h: item.h };
  const g = tableGeometry(item);
  let hw = g.w / 2;
  let hh = g.h / 2;
  for (const c of g.chairs) {
    hw = Math.max(hw, Math.abs(c.x) + CHAIR_W / 2);
    hh = Math.max(hh, Math.abs(c.y) + CHAIR_W / 2);
  }
  return { w: hw * 2, h: hh * 2 };
}

type P = [number, number];

const rotate = ([x, y]: P, deg: number): P => {
  if (!deg) return [x, y];
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
};

/** From the item's own frame to the room. */
export const toRoom = (item: Pick<PlanItem, "x" | "y" | "rotation">) => (p: P): P => {
  const [x, y] = rotate(p, item.rotation);
  return [item.x + x, item.y + y];
};

/** From the room to the item's own frame. */
export const toItem = (item: Pick<PlanItem, "x" | "y" | "rotation">, [x, y]: P): P => rotate([x - item.x, y - item.y], -item.rotation);

/** The four corners of the item (with chairs), in the room. */
export function itemCorners(item: PlanItem, pad = 0): P[] {
  const { w, h } = outerSize(item);
  const m = toRoom(item);
  const [a, b] = [w / 2 + pad, h / 2 + pad];
  return [m([-a, -b]), m([a, -b]), m([a, b]), m([-a, b])];
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The upright box around the item (with chairs). */
export function itemBounds(item: PlanItem, pad = 0): Box {
  const cs = itemCorners(item, pad);
  const xs = cs.map((c) => c[0]);
  const ys = cs.map((c) => c[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function boundsOf(items: PlanItem[]): Box | null {
  if (!items.length) return null;
  const bs = items.map((i) => itemBounds(i));
  return { x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)), x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)) };
}

// ---------------------------------------------------------------- drawing

export const COLORS = {
  ink: "#2b2126",
  muted: "#7c7075",
  paper: "#fffdfb",
  white: "#ffffff",
  linen: "#efeae6",
  chair: "#ece5df",
  wine: "#7b2142",
  wineSoft: "#f6e9ed",
  danger: "#9b1c1c",
  dangerSoft: "#fbeaea",
  parquetA: "#f5eee6",
  parquetB: "#e7dacb",
  stage: "#3d3036",
};

export type Prim =
  | { t: "path"; d: string; fill?: string; stroke?: string; sw?: number; dash?: number[] }
  | { t: "text"; x: number; y: number; text: string; size: number; font: "serif" | "sans" | "bold"; color: string };

const n1 = (v: number) => Math.round(v * 10) / 10;
const pt = ([x, y]: P) => `${n1(x)} ${n1(y)}`;

/** A rounded rectangle centred on 0,0 of a frame, drawn through `m` into the room. */
function roundRect(m: (p: P) => P, w: number, h: number, r: number): string {
  const [x0, y0, x1, y1] = [-w / 2, -h / 2, w / 2, h / 2];
  r = Math.min(r, w / 2, h / 2);
  const q = (c: P, e: P) => `Q ${pt(m(c))} ${pt(m(e))}`;
  return [
    `M ${pt(m([x0 + r, y0]))}`,
    `L ${pt(m([x1 - r, y0]))}`,
    q([x1, y0], [x1, y0 + r]),
    `L ${pt(m([x1, y1 - r]))}`,
    q([x1, y1], [x1 - r, y1]),
    `L ${pt(m([x0 + r, y1]))}`,
    q([x0, y1], [x0, y1 - r]),
    `L ${pt(m([x0, y0 + r]))}`,
    q([x0, y0], [x0 + r, y0]),
    "Z",
  ].join(" ");
}

function circle([cx, cy]: P, r: number): string {
  return `M ${n1(cx - r)} ${n1(cy)} A ${n1(r)} ${n1(r)} 0 1 0 ${n1(cx + r)} ${n1(cy)} A ${n1(r)} ${n1(r)} 0 1 0 ${n1(cx - r)} ${n1(cy)} Z`;
}

const polygon = (ps: P[]) => `M ${ps.map(pt).join(" L ")} Z`;

/** How wide the item is on the page once turned (to fit an upright text in it). */
function uprightSize(w: number, h: number, deg: number) {
  const r = (deg * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(r)), Math.abs(Math.sin(r))];
  return { w: c * w + s * h, h: s * w + c * h };
}

/** A font size that keeps `text` within `width` (an estimate, the same on screen and on paper). */
const fitSize = (text: string, width: number, max: number) => Math.max(8, Math.min(max, width / Math.max(1, text.length * 0.56)));

/** The number or name written on a table: "4" for table 4, otherwise its name. */
export function tableText(item: PlanItem): string {
  const key = tableKey(item.table);
  if (key.startsWith("#")) return key.slice(1).toUpperCase();
  return (item.table ?? "").trim() || (item.kind === "head" ? "Mesa de honra" : "");
}

/** People at a table out of its chairs: shown as "6/8"; red when there are more people than chairs. */
export interface TableFill {
  people: number;
}

/** Everything drawn for one item, in room coordinates. */
export function itemPrims(item: PlanItem, fill?: TableFill | null): Prim[] {
  const m = toRoom(item);
  const out: Prim[] = [];

  if (isTable(item.kind)) {
    const g = tableGeometry(item);
    const seats = g.chairs.length;
    const over = !!fill && fill.people > seats;
    for (const c of g.chairs) {
      const cm = (p: P): P => m(((q) => [q[0] + c.x, q[1] + c.y] as P)(rotate(p, c.angle)));
      out.push({ t: "path", d: roundRect(cm, CHAIR_W, CHAIR_D, 9), fill: COLORS.chair, stroke: COLORS.muted, sw: 1.5 });
    }
    const top = g.shape === "circle" ? circle(m([0, 0]), g.w / 2) : roundRect(m, g.w, g.h, 6);
    out.push({ t: "path", d: top, fill: over ? COLORS.dangerSoft : COLORS.white, stroke: over ? COLORS.danger : COLORS.ink, sw: over ? 3.5 : 2.5 });

    const label = tableText(item);
    const numeric = /^\d+[A-Z]?$/.test(label);
    const box = uprightSize(g.w, g.h, item.rotation);
    const avail = g.shape === "circle" ? g.w * 0.8 : box.w * 0.86;
    const base = g.shape === "circle" ? g.w * (numeric ? 0.3 : 0.17) : Math.min(box.h * 0.42, numeric ? 34 : 28);
    const size = fitSize(label, avail, base);
    const countSize = g.shape === "circle" ? Math.max(13, Math.min(g.w * 0.145, 24)) : Math.min(18, box.h * 0.24);
    const [cx, cy] = m([0, 0]);
    const hasCount = !!fill;
    if (label) {
      out.push({ t: "text", x: cx, y: hasCount ? cy - countSize * 0.55 : cy, text: label, size, font: numeric ? "bold" : "serif", color: over ? COLORS.danger : COLORS.ink });
    }
    if (hasCount) {
      out.push({
        t: "text",
        x: cx,
        y: label ? cy + size * 0.5 + countSize * 0.3 : cy,
        text: `${fill.people}/${seats}`,
        size: countSize,
        font: over ? "bold" : "sans",
        color: over ? COLORS.danger : COLORS.muted,
      });
    }
    return out;
  }

  const kind = item.kind as ZoneKind;
  const { w, h } = item;
  const text = (item.label ?? ZONES[kind].name).trim();
  const box = uprightSize(w, h, item.rotation);
  const [cx, cy] = m([0, 0]);
  let color = COLORS.ink;
  let maxText = 40;

  switch (kind) {
    case "dance": {
      out.push({ t: "path", d: roundRect(m, w, h, 4), fill: COLORS.parquetA });
      const nx = Math.max(2, Math.round(w / 50));
      const ny = Math.max(2, Math.round(h / 50));
      const [cw, ch] = [w / nx, h / ny];
      const cells: string[] = [];
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++)
          if ((i + j) % 2 === 0) {
            const x0 = -w / 2 + i * cw;
            const y0 = -h / 2 + j * ch;
            cells.push(polygon([m([x0, y0]), m([x0 + cw, y0]), m([x0 + cw, y0 + ch]), m([x0, y0 + ch])]));
          }
      out.push({ t: "path", d: cells.join(" "), fill: COLORS.parquetB });
      out.push({ t: "path", d: roundRect(m, w, h, 4), stroke: COLORS.ink, sw: 2.5 });
      maxText = 44;
      break;
    }
    case "dj":
    case "band":
      out.push({ t: "path", d: roundRect(m, w, h, 8), fill: COLORS.stage, stroke: COLORS.stage, sw: 2 });
      color = COLORS.paper;
      break;
    case "cake":
      out.push({ t: "path", d: circle([cx, cy], Math.min(w, h) / 2), fill: COLORS.wineSoft, stroke: COLORS.wine, sw: 2.5 });
      out.push({ t: "path", d: circle([cx, cy], Math.min(w, h) / 2 - 8), stroke: COLORS.wine, sw: 1, dash: [4, 4] });
      color = COLORS.wine;
      maxText = 22;
      break;
    case "photo":
      out.push({ t: "path", d: roundRect(m, w, h, 10), stroke: COLORS.ink, sw: 2, dash: [10, 8] });
      break;
    case "arch": {
      // An arch seen from above: a curved band with a flower at each foot.
      out.push({ t: "path", d: roundRect(m, w, h, h / 2), fill: COLORS.wineSoft, stroke: COLORS.wine, sw: 2 });
      const r = Math.max(5, Math.min(h * 0.3, 14));
      out.push({ t: "path", d: [-1, 1].map((sx) => circle(m([sx * (w / 2 - h / 2), 0]), r)).join(" "), fill: COLORS.white, stroke: COLORS.wine, sw: 1.5 });
      if (text) out.push({ t: "text", x: cx, y: cy, text, size: fitSize(text, Math.max(20, box.w - h * 1.6) * 0.9, box.h * 0.5), font: "serif", color: COLORS.wine });
      return out;
    }
    case "entrance": {
      // Double door opening into the room: two leaves hinged at the bottom corners.
      const r = Math.min(w / 2, h);
      const hinge = (sx: number) => {
        const a = m([(sx * w) / 2, h / 2]);
        const b = m([(sx * w) / 2, h / 2 - r]);
        const c = m([(sx * w) / 2 - sx * r, h / 2]);
        return `M ${pt(a)} L ${pt(b)} A ${n1(r)} ${n1(r)} 0 0 ${sx < 0 ? 1 : 0} ${pt(c)}`;
      };
      out.push({ t: "path", d: polygon([m([-w / 2 - 12, h / 2 - 3]), m([w / 2 + 12, h / 2 - 3]), m([w / 2 + 12, h / 2 + 3]), m([-w / 2 - 12, h / 2 + 3])]), fill: COLORS.paper });
      out.push({ t: "path", d: `${hinge(-1)} ${hinge(1)}`, stroke: COLORS.ink, sw: 2 });
      // The name goes just above the swing of the doors.
      const size = fitSize(text, w * 1.1, 22);
      const [tx, ty] = m([0, h / 2 - r - size * 0.9]);
      out.push({ t: "text", x: tx, y: ty, text, size, font: "sans", color: COLORS.ink });
      return out;
    }
    case "label":
      maxText = 36;
      break;
    default:
      // Bar, buffet, desserts, gifts: a serving table.
      out.push({ t: "path", d: roundRect(m, w, h, 8), fill: COLORS.wineSoft, stroke: COLORS.wine, sw: 2 });
      color = COLORS.wine;
  }

  if (text) out.push({ t: "text", x: cx, y: cy, text, size: fitSize(text, box.w * 0.86, Math.min(box.h * 0.42, maxText)), font: "serif", color });
  return out;
}

/** The room's floor and walls. */
export function roomPrims(plan: FloorPlan): Prim[] {
  const d = polygon([
    [0, 0],
    [plan.width, 0],
    [plan.width, plan.height],
    [0, plan.height],
  ]);
  return [{ t: "path", d, fill: COLORS.paper, stroke: COLORS.ink, sw: 10 }];
}

// ---------------------------------------------------------------- editing

let counter = 0;
export const newPlanId = () => `p${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** The smallest table number not yet on the plan. */
export function nextTableNumber(items: PlanItem[]): number {
  const used = new Set(items.filter((i) => isTable(i.kind)).map((i) => tableKey(i.table)));
  for (let n = 1; ; n++) if (!used.has(`#${n}`)) return n;
}

export function makeItem(kind: PlanKind, opts: Partial<PlanItem> = {}): PlanItem {
  if (isTable(kind)) {
    return {
      id: newPlanId(),
      kind,
      x: 0,
      y: 0,
      rotation: 0,
      w: 0,
      h: 0,
      seats: TABLES[kind].seats,
      ends: kind === "rect" ? true : undefined,
      table: kind === "head" ? "Mesa de honra" : undefined,
      ...opts,
    };
  }
  const z = ZONES[kind];
  return { id: newPlanId(), kind, x: 0, y: 0, rotation: 0, w: z.w, h: z.h, ...opts };
}

const snap = (v: number, step = GRID) => Math.round(v / step) * step;

/**
 * Somewhere in the room where a box of this size fits without touching anything:
 * the first free place reading from the top left, or the centre when the room is full.
 */
export function freeSpot(plan: FloorPlan, w: number, h: number, ignore: Set<string> = new Set()): { x: number; y: number } {
  const margin = 30;
  const others = plan.items.filter((i) => !ignore.has(i.id)).map((i) => itemBounds(i, 20));
  for (let y = margin + h / 2; y <= plan.height - margin - h / 2; y += 20)
    for (let x = margin + w / 2; x <= plan.width - margin - w / 2; x += 20) {
      const box = { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
      if (!others.some((o) => overlaps(o, box))) return { x: snap(x), y: snap(y) };
    }
  return { x: snap(plan.width / 2), y: snap(plan.height / 2) };
}

/** Adds items as one block in a free place. Tables without a number get the next free ones. */
export function addItems(plan: FloorPlan, block: PlanItem[]): { plan: FloorPlan; ids: string[] } {
  const items = [...plan.items];
  const placed: PlanItem[] = [];
  for (const b of block) {
    const it = { ...b, id: newPlanId() };
    if (isTable(it.kind) && it.table === undefined) it.table = String(nextTableNumber([...items, ...placed]));
    placed.push(it);
  }
  const box = boundsOf(placed)!;
  const spot = freeSpot(plan, box.x1 - box.x0, box.y1 - box.y0);
  const dx = spot.x - (box.x0 + box.x1) / 2;
  const dy = spot.y - (box.y0 + box.y1) / 2;
  const moved = placed.map((i) => ({ ...i, x: snap(i.x + dx), y: snap(i.y + dy) }));
  return { plan: { ...plan, items: [...items, ...moved] }, ids: moved.map((i) => i.id) };
}

/** Copies of the items, a little lower and to the right; tables get new numbers. */
export function duplicateItems(plan: FloorPlan, ids: Set<string>): { plan: FloorPlan; ids: string[] } {
  const items = [...plan.items];
  const copies: PlanItem[] = [];
  for (const i of plan.items) {
    if (!ids.has(i.id)) continue;
    const c: PlanItem = { ...i, id: newPlanId(), x: Math.min(plan.width, i.x + 40), y: Math.min(plan.height, i.y + 40) };
    if (isTable(c.kind) && c.kind !== "head") c.table = String(nextTableNumber([...items, ...copies]));
    copies.push(c);
  }
  return { plan: { ...plan, items: [...items, ...copies] }, ids: copies.map((c) => c.id) };
}

export type Align = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hspace" | "vspace";

/** Lines up the chosen items (by their outer boxes), or spaces them evenly. */
export function alignItems(plan: FloorPlan, ids: Set<string>, how: Align): FloorPlan {
  const chosen = plan.items.filter((i) => ids.has(i.id));
  if (chosen.length < 2) return plan;
  const all = boundsOf(chosen)!;
  const pos = new Map<string, { x: number; y: number }>();
  if (how === "hspace" || how === "vspace") {
    const horiz = how === "hspace";
    const sorted = [...chosen].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
    const first = horiz ? sorted[0].x : sorted[0].y;
    const last = horiz ? sorted[sorted.length - 1].x : sorted[sorted.length - 1].y;
    sorted.forEach((i, k) => {
      const v = first + ((last - first) * k) / (sorted.length - 1);
      pos.set(i.id, horiz ? { x: v, y: i.y } : { x: i.x, y: v });
    });
  } else {
    for (const i of chosen) {
      const b = itemBounds(i);
      const [hw, hh] = [(b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2];
      const x = how === "left" ? all.x0 + hw : how === "right" ? all.x1 - hw : how === "hcenter" ? (all.x0 + all.x1) / 2 : i.x;
      const y = how === "top" ? all.y0 + hh : how === "bottom" ? all.y1 - hh : how === "vcenter" ? (all.y0 + all.y1) / 2 : i.y;
      pos.set(i.id, { x, y });
    }
  }
  return { ...plan, items: plan.items.map((i) => (pos.has(i.id) ? { ...i, ...pos.get(i.id)! } : i)) };
}

export function seatCount(plan: FloorPlan): number {
  return plan.items.reduce((s, i) => s + (isTable(i.kind) ? tableGeometry(i).chairs.length : 0), 0);
}

/** A table sized for this many people: round up to 12, otherwise a long table. */
export function tableFor(people: number, table: string): PlanItem {
  const even = Math.max(2, Math.ceil(people / 2) * 2);
  if (people <= 12) return makeItem("round", { seats: Math.max(8, even), table });
  return makeItem("rect", { seats: even + 2, ends: true, table });
}

// ---------------------------------------------------------------- ready-made blocks and rooms

const T = (kind: TableKind, x: number, y: number, seats: number, extra: Partial<PlanItem> = {}) => makeItem(kind, { x, y, seats, ...extra });
const Z = (kind: ZoneKind, x: number, y: number, extra: Partial<PlanItem> = {}) => makeItem(kind, { x, y, ...extra });

/** Groups of tables to drop in at once and adjust. */
export const TABLE_SETS: { id: string; name: string; hint: string; make: () => PlanItem[] }[] = [
  {
    id: "row3",
    name: "3 redondas em fila",
    hint: "8 lugares cada",
    make: () => [0, 1, 2].map((k) => T("round", k * 280, 0, 8)),
  },
  {
    id: "grid6",
    name: "6 redondas",
    hint: "Em 2 filas, 10 lugares cada",
    make: () => [0, 1, 2].flatMap((c) => [0, 1].map((r) => T("round", c * 300, r * 300, 10))),
  },
  {
    id: "rect4",
    name: "4 retangulares",
    hint: "Lado a lado, 10 lugares cada",
    make: () => [0, 1, 2, 3].map((k) => T("rect", k * 200, 0, 10, { rotation: 90, ends: true })),
  },
  {
    id: "mixed",
    name: "Redondas e retangulares",
    hint: "Alternadas, 8 lugares cada",
    make: () => [T("round", 0, 0, 8), T("rect", 280, 0, 8, { rotation: 90, ends: true }), T("round", 560, 0, 8)],
  },
  {
    id: "imperial",
    name: "Mesa imperial",
    hint: "Uma mesa longa, 24 lugares",
    make: () => [T("rect", 0, 0, 24, { ends: true })],
  },
  {
    id: "u",
    name: "Mesas em U",
    hint: "3 mesas longas, 34 lugares",
    make: () => [
      T("rect", 0, 0, 14, { ends: false }),
      T("rect", -280, 330, 10, { rotation: 90, ends: false }),
      T("rect", 280, 330, 10, { rotation: 90, ends: false }),
    ],
  },
];

/** Numbers the tables 1, 2, 3… in the order given (the head table keeps its name). */
function numbered(items: PlanItem[]): PlanItem[] {
  let n = 0;
  return items.map((i) => (isTable(i.kind) && i.kind !== "head" ? { ...i, table: String(++n) } : i));
}

/** Rooms to start from, each one a common way to organise a party. */
export const ROOM_TEMPLATES: { id: string; name: string; hint: string; make: () => FloorPlan }[] = [
  {
    id: "empty",
    name: "Sala vazia",
    hint: "Começar do zero",
    make: () => ({ width: 2400, height: 1600, items: [] }),
  },
  {
    id: "classic",
    name: "Mesas redondas",
    hint: "12 mesas de 10 à volta da pista",
    make: () => {
      const cols = [250, 560, 1820, 2130];
      const rows = [440, 790, 1140];
      return {
        width: 2400,
        height: 1600,
        items: [
          Z("arch", 1200, 60),
          T("head", 1200, 190, 6),
          Z("desserts", 860, 150),
          Z("cake", 1540, 150),
          Z("dance", 1200, 760, { w: 560, h: 520 }),
          ...numbered(cols.flatMap((x) => rows.map((y) => T("round", x, y, 10)))),
          Z("dj", 1200, 1160),
          Z("bar", 420, 1480),
          Z("gifts", 2340, 860, { w: 90, h: 220 }),
          Z("photo", 2335, 480, { w: 110, h: 170 }),
          Z("entrance", 1700, 1545),
        ],
      };
    },
  },
  {
    id: "rows",
    name: "Mesas retangulares",
    hint: "12 mesas de 10 em filas",
    make: () => {
      const cols = [200, 520, 1080, 1400];
      const rows = [1000, 1450, 1900];
      return {
        width: 1600,
        height: 2400,
        items: [
          Z("dj", 800, 170, { w: 300, h: 110 }),
          Z("bar", 1350, 120, { w: 300, h: 80 }),
          Z("dance", 800, 470, { w: 520, h: 320 }),
          Z("cake", 800, 720),
          ...numbered(rows.flatMap((y) => cols.map((x) => T("rect", x, y, 10, { rotation: 90, ends: true })))),
          Z("buffet", 800, 2270, { w: 520, h: 90 }),
          Z("entrance", 250, 2345),
        ],
      };
    },
  },
  {
    id: "mixed",
    name: "Misto",
    hint: "Redondas, retangulares e mesas longas",
    make: () => {
      const W = 2600;
      const side = (mirror: boolean) => {
        const X = (x: number) => (mirror ? W - x : x);
        return [
          T("round", X(230), 230, 10),
          T("round", X(560), 230, 8),
          T("round", X(890), 230, 10),
          T("rect", X(230), 580, 8, { rotation: 90, ends: true }),
          T("round", X(560), 580, 8),
          T("rect", X(890), 580, 8, { rotation: 90, ends: true }),
          T("rect", X(560), 880, 24, { ends: true }),
          T("rect", X(230), 1230, 8, { rotation: 90, ends: true }),
          T("round", X(700), 1230, 10),
        ];
      };
      return {
        width: W,
        height: 1500,
        items: [Z("dance", 1300, 560, { w: 400, h: 800 }), Z("band", 1300, 1250, { w: 400, h: 260 }), ...numbered([...side(true), ...side(false)]), Z("entrance", 1950, 1445)],
      };
    },
  },
  {
    id: "imperial",
    name: "Mesas imperiais",
    hint: "4 mesas longas e a mesa de honra",
    make: () => ({
      width: 2600,
      height: 1500,
      items: [
        T("head", 1300, 200, 10),
        Z("cake", 900, 180),
        Z("dj", 1800, 180),
        ...numbered([400, 800, 1800, 2200].map((x) => T("rect", x, 780, 24, { rotation: 90, ends: true }))),
        Z("dance", 1300, 780, { w: 500, h: 500 }),
        Z("bar", 320, 1420, { w: 320, h: 80 }),
        Z("buffet", 1300, 1420, { w: 520, h: 90 }),
        Z("gifts", 2280, 1420),
        Z("entrance", 1850, 1445),
      ],
    }),
  },
];

/** A plan read back from storage: anything unexpected is dropped rather than breaking the editor. */
export function cleanPlan(p: unknown): FloorPlan | null {
  if (!p || typeof p !== "object") return null;
  const raw = p as Partial<FloorPlan>;
  if (!(Number(raw.width) > 0) || !(Number(raw.height) > 0) || !Array.isArray(raw.items)) return null;
  const kinds = new Set<string>([...Object.keys(TABLES), ...Object.keys(ZONES)]);
  const items = raw.items.filter(
    (i): i is PlanItem => !!i && typeof i === "object" && kinds.has((i as PlanItem).kind) && Number.isFinite((i as PlanItem).x) && Number.isFinite((i as PlanItem).y),
  );
  return { width: Number(raw.width), height: Number(raw.height), items: items.map((i) => ({ ...i, rotation: Number(i.rotation) || 0 })) };
}
