"use client";

import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Cake,
  CakeSlice,
  Camera,
  Copy,
  Disc3,
  DoorOpen,
  FileDown,
  Flower2,
  Gift,
  Guitar,
  LayoutGrid,
  ListChecks,
  LoaderCircle,
  Maximize,
  Redo2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  UtensilsCrossed,
  Wine,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { renderPdf } from "@/lib/design";
import {
  addItems,
  alignItems,
  boundsOf,
  duplicateItems,
  GRID,
  isHostTable,
  isTable,
  itemBounds,
  itemCorners,
  itemName,
  itemPrims,
  makeItem,
  outerSize,
  overlaps,
  ROOM_MIN,
  ROOM_TEMPLATES,
  roomPrims,
  TABLE_SETS,
  TABLES,
  tableFor,
  tableGeometry,
  toItem,
  toRoom,
  ZONES,
  type Align,
  type Box,
  type FloorPlan,
  type PlanItem,
  type Prim,
  type TableFill,
  type TableKind,
  type ZoneKind,
} from "@/lib/floorplan";
import { floorPlanPdf } from "@/lib/floorplanPdf";
import { loadFont } from "@/lib/fonts";
import type { GuestList } from "@/lib/guests";
import { TablePicker } from "./TablePicker";
import { groupByTable, peopleIn, seatingPdf, tableCellValue, tableKey, tableLabel } from "@/lib/seating";
import { downloadBytes } from "@/lib/template";
import { Menu, MenuItem, Segmented, ui } from "./ui";

const FONT_CSS = { serif: "'PI Prata', Georgia, serif", sans: "'PI Lato', system-ui, sans-serif", bold: "'PI Lato Bold', system-ui, sans-serif" };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Convite";
const snap = (v: number, step = GRID) => Math.round(v / step) * step;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Only read in event handlers (to group quick edits into one undo step). */
const clock = () => Date.now();

const ZONE_ICONS: Record<ZoneKind, ReactNode> = {
  dance: <Sparkles size={16} />,
  dj: <Disc3 size={16} />,
  band: <Guitar size={16} />,
  bar: <Wine size={16} />,
  buffet: <UtensilsCrossed size={16} />,
  desserts: <CakeSlice size={16} />,
  cake: <Cake size={16} />,
  gifts: <Gift size={16} />,
  photo: <Camera size={16} />,
  arch: <Flower2 size={16} />,
  entrance: <DoorOpen size={16} />,
  label: <Type size={16} />,
};

/** Who sits at each table, by table key. */
interface Seated {
  people: number;
  rows: number[];
  label: string;
  /** The value in the guests' «Mesa» cells ("4", "Noivos"). */
  value: string;
}

function PrimView({ p }: { p: Prim }) {
  if (p.t === "path") return <path d={p.d} fill={p.fill ?? "none"} stroke={p.stroke} strokeWidth={p.sw} strokeDasharray={p.dash?.join(" ")} strokeLinejoin="round" />;
  return (
    <text x={p.x} y={p.y} fontSize={p.size} fontFamily={FONT_CSS[p.font]} textAnchor="middle" dominantBaseline="central" fill={p.color}>
      {p.text}
    </text>
  );
}

/** A small drawing of some items (palette buttons, room templates). */
function Mini({ items, room, className }: { items: PlanItem[]; room?: { width: number; height: number }; className?: string }) {
  const box: Box = room ? { x0: 0, y0: 0, x1: room.width, y1: room.height } : (boundsOf(items) ?? { x0: 0, y0: 0, x1: 100, y1: 100 });
  const pad = room ? 30 : 12;
  return (
    <svg viewBox={`${box.x0 - pad} ${box.y0 - pad} ${box.x1 - box.x0 + pad * 2} ${box.y1 - box.y0 + pad * 2}`} className={className} aria-hidden>
      {room && roomPrims({ ...room, items: [] }).map((p, k) => <PrimView key={k} p={p} />)}
      {sortForDrawing(items).map((i) => itemPrims(i).map((p, k) => <PrimView key={`${i.id}-${k}`} p={p} />))}
    </svg>
  );
}

/** Zones first, tables on top (a table at the edge of the dance floor stays readable). */
const sortForDrawing = (items: PlanItem[]) => [...items].sort((a, b) => Number(isTable(a.kind)) - Number(isTable(b.kind)));

/**
 * The room plan: start from a template, then drop in tables and spaces and arrange them.
 * Each table is a table of the guest list (its number), so the plan shows how many people
 * sit there and turns red when there are more people than chairs.
 */
export default function FloorPlanView(props: {
  plan: FloorPlan | null;
  onChange: (plan: FloorPlan | null) => void;
  list: GuestList;
  nameColumn: string;
  tableCol: string | null;
  title: string;
  onGuestsChange: (list: GuestList) => void;
  onOpenTable: (key: string) => void;
}) {
  const groups = useMemo(() => groupByTable(props.list, props.tableCol), [props.list, props.tableCol]);
  const seated = useMemo(() => {
    const map = new Map<string, Seated>();
    for (const g of groups) {
      if (g.key === "") continue;
      map.set(g.key, { people: peopleIn(props.list, g.rows, props.nameColumn) ?? g.rows.length, rows: g.rows, label: g.label, value: g.value });
    }
    return map;
  }, [groups, props.list, props.nameColumn]);

  if (!props.plan) return <TemplateChooser seated={seated} onPick={props.onChange} />;
  return <PlanEditor {...props} plan={props.plan} seated={seated} />;
}

// ---------------------------------------------------------------- start

/** A plan with the guest list's tables, each sized for its people, around a dance floor. */
function planFromList(seated: Map<string, Seated>, base?: FloorPlan): { plan: FloorPlan; ids: string[] } {
  const keys = [...seated.keys()];
  let plan: FloorPlan = base ?? {
    width: 2400,
    height: Math.max(1600, Math.ceil((keys.length + 4) / 7) * 320 + 300),
    items: [makeItem("dance", { x: 1200, y: 600, w: 500, h: 460 })],
  };
  const ids: string[] = [];
  for (const k of keys) {
    const s = seated.get(k)!;
    const value = tableCellValue(s.label);
    const r = addItems(plan, [tableFor(s.people, value)]);
    plan = r.plan;
    ids.push(...r.ids);
  }
  return { plan, ids };
}

function TemplateChooser({ seated, onPick }: { seated: Map<string, Seated>; onPick: (p: FloorPlan) => void }) {
  const templates = useMemo(() => ROOM_TEMPLATES.map((t) => ({ ...t, plan: t.make() })), []);
  const fromList = seated.size > 0 ? planFromList(seated).plan : null;
  const card = "group flex flex-col overflow-hidden rounded-2xl border border-hairline bg-white text-left transition-colors hover:border-wine/50";
  return (
    <div className="h-full overflow-auto bg-linen/40" data-plan-templates>
      <div className="mx-auto max-w-5xl px-6 py-8">
        <h2 className="font-display text-[30px] font-semibold leading-tight">Como quer começar a planta?</h2>
        <p className={`${ui.hint} mt-1 max-w-xl`}>
          Escolha um modelo e ajuste-o à sua sala. Tudo pode ser mudado depois: arraste, rode, acrescente ou apague mesas e espaços.
        </p>
        <ul className="mt-6 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
          {fromList && (
            <li>
              <button className={`${card} border-wine/40`} onClick={() => onPick(planFromList(seated).plan)} data-template="list">
                <Mini items={fromList.items} room={fromList} className="aspect-[3/2] w-full bg-linen/50 p-2" />
                <span className="border-t border-hairline p-3">
                  <span className="block text-sm font-semibold text-wine">Com as mesas da lista</span>
                  <span className="block text-xs text-muted">{plural(seated.size, "mesa", "mesas")}, cada uma com lugares para quem lá está</span>
                </span>
              </button>
            </li>
          )}
          {templates.map((t) => (
            <li key={t.id}>
              <button className={card} onClick={() => onPick(t.make())} data-template={t.id}>
                <Mini items={t.plan.items} room={t.plan} className="aspect-[3/2] w-full bg-linen/50 p-2" />
                <span className="border-t border-hairline p-3">
                  <span className="block text-sm font-semibold">{t.name}</span>
                  <span className="block text-xs text-muted">{t.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- editor

type Pt = { x: number; y: number };
type Drag =
  | { kind: "move"; start: Pt; base: FloorPlan; ids: Set<string>; anchor: string; moved: boolean }
  | { kind: "rotate"; id: string; base: FloorPlan; moved: boolean }
  | { kind: "resize"; id: string; sx: number; sy: number; base: FloorPlan; moved: boolean }
  | { kind: "room"; edge: "e" | "s" | "se"; base: FloorPlan; moved: boolean }
  | { kind: "marquee"; start: Pt; additive: boolean; initial: Set<string>; moved: boolean };

function PlanEditor({
  plan,
  onChange,
  list,
  nameColumn,
  tableCol,
  title,
  seated,
  onGuestsChange,
  onOpenTable,
}: {
  plan: FloorPlan;
  onChange: (plan: FloorPlan | null) => void;
  list: GuestList;
  nameColumn: string;
  tableCol: string | null;
  title: string;
  seated: Map<string, Seated>;
  onGuestsChange: (list: GuestList) => void;
  onOpenTable: (key: string) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [view, setView] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [guides, setGuides] = useState<{ x?: number; y?: number } | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const past = useRef<FloorPlan[]>([]);
  const future = useRef<FloorPlan[]>([]);
  const lastStep = useRef<{ key?: string; at: number }>({ at: 0 });

  const margin = Math.max(plan.width, plan.height) * 0.06;
  const fit = { x: -margin, y: -margin, w: plan.width + margin * 2, h: plan.height + margin * 2 };
  const vb = view ?? fit;
  const scale = Math.min(size.w / vb.w, size.h / vb.h); // px per plan unit
  const upp = 1 / scale;

  const selItems = plan.items.filter((i) => selected.has(i.id));
  const single = selItems.length === 1 ? selItems[0] : null;
  /** Guests at a table out of its chairs. The hosts' table shows nothing until guests sit there. */
  const fillOf = (item: PlanItem): TableFill | null => {
    if (!tableCol || !isTable(item.kind)) return null;
    const here = seated.get(tableKey(item.table));
    return here || !isHostTable(item) ? { people: here?.people ?? 0 } : null;
  };
  /** Tables for guests: all but the hosts' table, unless guests were put there too. */
  const forGuests = (item: PlanItem) => isTable(item.kind) && (!isHostTable(item) || seated.has(tableKey(item.table)));

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel: scroll to move around, Ctrl + wheel (or pinch) to zoom at the pointer.
  const fitRef = useRef(fit);
  useEffect(() => {
    fitRef.current = fit;
  });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((cur) => {
        const v = cur ?? fitRef.current;
        const ctm = svg.getScreenCTM();
        if (!ctm) return v;
        if (e.ctrlKey || e.metaKey) {
          const f = Math.exp(e.deltaY * 0.0025);
          const w = clamp(v.w * f, fitRef.current.w * 0.15, fitRef.current.w * 3);
          const k = w / v.w;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
          return { x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w, h: v.h * k };
        }
        return { ...v, x: v.x + e.deltaX / ctm.a, y: v.y + e.deltaY / ctm.a };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  function zoom(f: number) {
    const v = vb;
    const w = clamp(v.w * f, fit.w * 0.15, fit.w * 3);
    const k = w / v.w;
    const [cx, cy] = [v.x + v.w / 2, v.y + v.h / 2];
    setView({ x: cx - (w / 2), y: cy - (v.h * k) / 2, w, h: v.h * k });
  }

  // ---- history

  function remember(base: FloorPlan, key?: string) {
    const now = clock();
    if (key && lastStep.current.key === key && now - lastStep.current.at < 1500) {
      lastStep.current.at = now;
      return;
    }
    past.current.push(base);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    lastStep.current = { key, at: now };
    setHistory({ undo: past.current.length, redo: future.current.length });
  }

  /** A change that can be undone. Changes with the same key in quick succession are one step. */
  function commit(next: FloorPlan, key?: string) {
    remember(plan, key);
    onChange(next);
  }

  function undo() {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(plan);
    lastStep.current = { at: 0 };
    onChange(prev);
    setHistory({ undo: past.current.length, redo: future.current.length });
  }

  function redo() {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(plan);
    lastStep.current = { at: 0 };
    onChange(next);
    setHistory({ undo: past.current.length, redo: future.current.length });
  }

  // ---- editing

  const patchItem = (id: string, patch: Partial<PlanItem>, key?: string) =>
    commit({ ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }, key);

  function add(block: PlanItem[]) {
    const r = addItems(plan, block);
    commit(r.plan);
    setSelected(new Set(r.ids));
  }

  /** Sets the «Mesa» cell of some guests (moving them to another table, or "" for none). */
  function seatRows(rows: number[], value: string) {
    if (!tableCol || !rows.length) return;
    const set = new Set(rows);
    onGuestsChange({ ...list, rows: list.rows.map((r, i) => (set.has(i) ? { ...r, [tableCol]: value } : r)) });
  }

  /** Deletes the selection. A table's guests stay on the list, without a table (after asking). */
  function remove() {
    if (!selItems.length) return;
    const keep = plan.items.filter((i) => !selected.has(i.id));
    const kept = new Set(keep.filter((i) => isTable(i.kind)).map((i) => tableKey(i.table)));
    const gone = [...new Set(selItems.filter((i) => isTable(i.kind)).map((i) => tableKey(i.table)))].filter((k) => k && !kept.has(k) && seated.has(k));
    if (tableCol && gone.length) {
      const rows = gone.flatMap((k) => seated.get(k)!.rows);
      const people = gone.reduce((n, k) => n + seated.get(k)!.people, 0);
      const names = gone.map((k) => seated.get(k)!.label).join(", ");
      const who = people === 1 ? "A pessoa fica" : `As ${people} pessoas ficam`;
      if (!window.confirm(`Apagar ${gone.length === 1 ? "a" : "as mesas"} ${names}? ${who} na lista, sem mesa.`)) return;
      seatRows(rows, "");
    }
    commit({ ...plan, items: keep });
    setSelected(new Set());
  }

  function duplicate() {
    if (!selItems.length) return;
    const r = duplicateItems(plan, selected);
    commit(r.plan);
    setSelected(new Set(r.ids));
  }

  function rotateBy(deg: number) {
    const ids = selected;
    commit({ ...plan, items: plan.items.map((i) => (ids.has(i.id) ? { ...i, rotation: (((i.rotation + deg) % 360) + 360) % 360 } : i)) }, `rotate-${[...ids].join()}`);
  }

  function align(how: Align) {
    commit(alignItems(plan, selected, how));
  }

  /**
   * Renames a table, and its guests go with it (the plan and the list are the same tables).
   * Picking a table that already has guests joins the two, after asking. False when cancelled.
   */
  function renameTable(item: PlanItem, value: string): boolean {
    const v = tableCellValue(value);
    if (v === (item.table ?? "")) return true;
    const oldKey = tableKey(item.table);
    const newKey = tableKey(v);
    const shared = plan.items.some((o) => o.id !== item.id && isTable(o.kind) && tableKey(o.table) === oldKey);
    const moving = tableCol && oldKey && oldKey !== newKey && !shared ? seated.get(oldKey) : undefined;
    if (moving && newKey && seated.has(newKey)) {
      const ok = window.confirm(`A ${tableLabel(v)} já tem convidados. Juntar com eles os da ${tableLabel(item.table)}?`);
      if (!ok) return false;
    }
    patchItem(item.id, { table: v });
    if (moving) seatRows(moving.rows, v);
    return true;
  }

  const onPlan = new Set(plan.items.filter((i) => isTable(i.kind)).map((i) => tableKey(i.table)));
  const missing = new Map([...seated].filter(([k]) => !onPlan.has(k)));

  function placeMissing() {
    const r = planFromList(missing, plan);
    commit(r.plan);
    setSelected(new Set(r.ids));
  }

  // ---- keyboard

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "Escape" && t?.closest?.("[data-plan-panel]")) {
        t.blur(); // a typed table name is kept (saved on blur)
        setSelected(new Set());
        return;
      }
      if (t?.closest?.("input, textarea, select, [contenteditable='true']") || document.querySelector('[role="dialog"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "z" || key === "y")) {
        e.preventDefault();
        if (key === "y" || e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === "a") {
        e.preventDefault();
        setSelected(new Set(plan.items.map((i) => i.id)));
        return;
      }
      if (!selItems.length) return;
      if (mod && key === "d") {
        e.preventDefault();
        duplicate();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        remove();
      } else if (e.key === "Escape") {
        setSelected(new Set());
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 50 : GRID;
        const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] ?? [0, 0];
        commit(
          { ...plan, items: plan.items.map((i) => (selected.has(i.id) ? { ...i, x: clamp(i.x + dx, 0, plan.width), y: clamp(i.y + dy, 0, plan.height) } : i)) },
          "nudge",
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- pointer

  const toPlan = (e: { clientX: number; clientY: number }): Pt => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  function begin(e: ReactPointerEvent, d: Drag) {
    e.stopPropagation();
    e.preventDefault();
    drag.current = d;
    svgRef.current?.setPointerCapture(e.pointerId);
  }

  function onItemDown(e: ReactPointerEvent, id: string) {
    if (e.button !== 0) return;
    let ids = selected;
    if (e.shiftKey) {
      ids = new Set(selected);
      if (ids.has(id)) {
        ids.delete(id);
        setSelected(ids);
        e.stopPropagation();
        return;
      }
      ids.add(id);
      setSelected(ids);
    } else if (!selected.has(id)) {
      ids = new Set([id]);
      setSelected(ids);
    }
    begin(e, { kind: "move", start: toPlan(e), base: plan, ids, anchor: id, moved: false });
  }

  function startRotate(e: ReactPointerEvent, id: string) {
    begin(e, { kind: "rotate", id, base: plan, moved: false });
  }

  function startResize(e: ReactPointerEvent, id: string, sx: number, sy: number) {
    begin(e, { kind: "resize", id, sx, sy, base: plan, moved: false });
  }

  function onBackgroundDown(e: ReactPointerEvent) {
    if (e.button !== 0) return;
    begin(e, { kind: "marquee", start: toPlan(e), additive: e.shiftKey, initial: e.shiftKey ? selected : new Set(), moved: false });
  }

  function onMove(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = toPlan(e);
    const firstMove = (base: FloorPlan) => {
      if (d.kind !== "marquee" && !d.moved) remember(base);
      d.moved = true;
    };

    if (d.kind === "move") {
      const dx = p.x - d.start.x;
      const dy = p.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) < 3 * upp) return;
      firstMove(d.base);
      const anchor = d.base.items.find((i) => i.id === d.anchor)!;
      let cx = anchor.x + dx;
      let cy = anchor.y + dy;
      const g: { x?: number; y?: number } = {};
      if (!e.altKey) {
        // Line up with the centre of another item or of the room; otherwise keep to the grid.
        const others = d.base.items.filter((i) => !d.ids.has(i.id));
        const tol = 8 * upp;
        const xs = [plan.width / 2, ...others.map((o) => o.x)];
        const ys = [plan.height / 2, ...others.map((o) => o.y)];
        const nx = xs.find((x) => Math.abs(x - cx) < tol);
        const ny = ys.find((y) => Math.abs(y - cy) < tol);
        if (nx !== undefined) g.x = cx = nx;
        else cx = snap(cx);
        if (ny !== undefined) g.y = cy = ny;
        else cy = snap(cy);
      }
      setGuides(g.x !== undefined || g.y !== undefined ? g : null);
      const ddx = cx - anchor.x;
      const ddy = cy - anchor.y;
      onChange({
        ...d.base,
        items: d.base.items.map((i) => (d.ids.has(i.id) ? { ...i, x: clamp(i.x + ddx, 0, d.base.width), y: clamp(i.y + ddy, 0, d.base.height) } : i)),
      });
    } else if (d.kind === "rotate") {
      firstMove(d.base);
      const item = d.base.items.find((i) => i.id === d.id)!;
      let a = (Math.atan2(p.y - item.y, p.x - item.x) * 180) / Math.PI + 90;
      if (!e.shiftKey) a = Math.round(a / 15) * 15;
      a = ((Math.round(a) % 360) + 360) % 360;
      onChange({ ...d.base, items: d.base.items.map((i) => (i.id === d.id ? { ...i, rotation: a } : i)) });
    } else if (d.kind === "resize") {
      firstMove(d.base);
      const item = d.base.items.find((i) => i.id === d.id)!;
      const [lx, ly] = toItem(item, [p.x, p.y]);
      const ox = (-d.sx * item.w) / 2; // the opposite corner stays put
      const oy = (-d.sy * item.h) / 2;
      let w = Math.max(40, snap(d.sx * (lx - ox)));
      let h = Math.max(30, snap(d.sy * (ly - oy)));
      if (item.kind === "cake") w = h = Math.max(w, h);
      const [cx, cy] = toRoom(item)([ox + (d.sx * w) / 2, oy + (d.sy * h) / 2]);
      onChange({ ...d.base, items: d.base.items.map((i) => (i.id === d.id ? { ...i, w, h, x: cx, y: cy } : i)) });
    } else if (d.kind === "room") {
      firstMove(d.base);
      const width = d.edge === "s" ? d.base.width : Math.max(ROOM_MIN, snap(p.x, 50));
      const height = d.edge === "e" ? d.base.height : Math.max(ROOM_MIN, snap(p.y, 50));
      onChange({ ...d.base, width, height });
    } else {
      if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 3 * upp) return;
      d.moved = true;
      const box = { x0: Math.min(d.start.x, p.x), y0: Math.min(d.start.y, p.y), x1: Math.max(d.start.x, p.x), y1: Math.max(d.start.y, p.y) };
      setMarquee(box);
      const hit = plan.items.filter((i) => overlaps(itemBounds(i), box)).map((i) => i.id);
      setSelected(new Set([...d.initial, ...hit]));
    }
  }

  function onUp(e: ReactPointerEvent) {
    const d = drag.current;
    drag.current = null;
    setGuides(null);
    setMarquee(null);
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (d?.kind === "marquee" && !d.moved && !d.additive) setSelected(new Set());
  }

  // ---- export

  async function download(kind: "a4" | "a3" | "list" | "png") {
    setBusy(true);
    setError(null);
    try {
      const [serif, sans, bold] = await Promise.all([loadFont("prata"), loadFont("lato"), loadFont("lato-bold")]);
      const appendix =
        kind === "list" && tableCol
          ? await seatingPdf(list, nameColumn, tableCol, { layout: "list", title, fonts: { heading: serif.bytes, body: sans.bytes } })
          : undefined;
      const bytes = await floorPlanPdf(plan, {
        title,
        paper: kind === "a3" ? "a3" : "a4",
        fillOf,
        fonts: { serif: serif.bytes, sans: sans.bytes, bold: bold.bytes },
        appendix,
      });
      const base = `${fileSafe(title)} - Planta da sala`;
      if (kind !== "png") {
        downloadBytes(bytes, `${base}.pdf`, "application/pdf");
        return;
      }
      const canvas = document.createElement("canvas");
      await renderPdf(bytes, 0, canvas, 3 / (window.devicePixelRatio || 1));
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("Não foi possível criar a imagem.");
      downloadBytes(new Uint8Array(await blob.arrayBuffer()), `${base}.png`, "image/png");
    } catch (e) {
      setError((e as Error).message || "Não foi possível descarregar a planta.");
    } finally {
      setBusy(false);
    }
  }

  // ---- drawing

  const tables = plan.items.filter(forGuests);
  const hostTables = plan.items.filter((i) => isTable(i.kind) && !forGuests(i));
  const seats = tables.reduce((s, t) => s + tableGeometry(t).chairs.length, 0);
  const peopleSeated = [...seated.values()].reduce((s, x) => s + x.people, 0);
  const overFull = tables.filter((t) => {
    const f = fillOf(t);
    return f && f.people > tableGeometry(t).chairs.length;
  });
  const handle = 7 * upp;
  const corners =
    single && !isTable(single.kind)
      ? [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([sx, sy]) => {
          const [x, y] = toRoom(single)([(sx * single.w) / 2, (sy * single.h) / 2]);
          return { id: single.id, sx, sy, x, y };
        })
      : [];
  const rotateArm = (() => {
    if (!single) return null;
    const top = outerSize(single).h / 2 + 10;
    const m = toRoom(single);
    const [ax, ay] = m([0, -top]);
    const [hx, hy] = m([0, -top - 28 * upp]);
    return { ax, ay, hx, hy };
  })();

  return (
    <div className="flex h-full min-h-0">
      {/* Palette */}
      <aside className="flex w-[230px] shrink-0 flex-col overflow-y-auto border-r border-hairline bg-paper" aria-label="Acrescentar à planta">
        <Section title="Mesas">
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(TABLES) as TableKind[]).map((k) => (
              <PaletteButton key={k} label={TABLES[k].name} hint={`${TABLES[k].seats} lugares`} onClick={() => add([makeItem(k)])}>
                <Mini items={[makeItem(k)]} className="h-10 w-full" />
              </PaletteButton>
            ))}
          </div>
        </Section>
        <Section title="Conjuntos de mesas">
          <div className="space-y-1.5">
            {TABLE_SETS.map((s) => (
              <button
                key={s.id}
                onClick={() => add(s.make())}
                className="flex w-full items-center gap-3 rounded-xl border border-hairline bg-white p-2 text-left transition-colors hover:border-wine/40"
              >
                <Mini items={s.make()} className="h-9 w-14 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium">{s.name}</span>
                  <span className="block truncate text-[11px] text-muted">{s.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </Section>
        <Section title="Espaços">
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(ZONES) as ZoneKind[]).map((k) => (
              <button
                key={k}
                onClick={() => add([makeItem(k)])}
                title={ZONES[k].name}
                className="flex h-[64px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-hairline bg-white px-1.5 text-center text-[12px] font-medium leading-tight transition-colors hover:border-wine/40"
              >
                <span className="shrink-0 text-wine">{ZONE_ICONS[k]}</span>
                <span className="w-full truncate">{ZONES[k].name}</span>
              </button>
            ))}
          </div>
        </Section>
      </aside>

      {/* Canvas column: tool bar, the room, then the summary. Stacked, never on top of the room. */}
      <div className="flex min-w-0 flex-1 flex-col bg-linen/50">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-paper/80 px-3 py-2">
          <div className="flex items-center gap-0.5" role="toolbar" aria-label="Planta">
            <button className={`${ui.icon} h-8 w-8`} onClick={undo} disabled={!history.undo} aria-label="Desfazer" title="Desfazer (Ctrl+Z)">
              <Undo2 size={16} />
            </button>
            <button className={`${ui.icon} h-8 w-8`} onClick={redo} disabled={!history.redo} aria-label="Refazer" title="Refazer (Ctrl+Shift+Z)">
              <Redo2 size={16} />
            </button>
            <span className="mx-1 h-5 w-px bg-hairline" />
            <button className={`${ui.icon} h-8 w-8`} onClick={() => zoom(1.25)} aria-label="Afastar">
              <ZoomOut size={16} />
            </button>
            <span className="w-11 text-center text-xs tabular-nums text-muted">{Math.round((fit.w / vb.w) * 100)}%</span>
            <button className={`${ui.icon} h-8 w-8`} onClick={() => zoom(0.8)} aria-label="Aproximar">
              <ZoomIn size={16} />
            </button>
            <button className={`${ui.icon} h-8 w-8`} onClick={() => setView(null)} aria-label="Ver a sala toda" title="Ver a sala toda">
              <Maximize size={15} />
            </button>
            <span className="mx-1 h-5 w-px bg-hairline" />
            <button
              className={`${ui.ghost} h-8 px-2.5 text-[13px]`}
              onClick={() => window.confirm("Trocar de modelo? A planta atual é apagada.") && onChange(null)}
            >
              <LayoutGrid size={15} /> Modelos
            </button>
          </div>
          <Menu
            label="Descarregar a planta"
            triggerProps={{ className: `${ui.primary} py-1.5`, "data-plan-download": "" }}
            trigger={
              <>
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : <FileDown size={16} />} Descarregar
              </>
            }
          >
            {(close) => (
              <>
                <MenuItem icon={<FileDown size={16} />} onClick={() => (close(), void download("a4"))}>
                  PDF em A4
                </MenuItem>
                <MenuItem icon={<FileDown size={16} />} onClick={() => (close(), void download("a3"))}>
                  PDF em A3 (maior)
                </MenuItem>
                {tableCol && list.rows.length > 0 && (
                  <MenuItem icon={<ListChecks size={16} />} onClick={() => (close(), void download("list"))}>
                    PDF com os convidados de cada mesa
                  </MenuItem>
                )}
                <MenuItem icon={<Camera size={16} />} onClick={() => (close(), void download("png"))}>
                  Imagem para WhatsApp (PNG)
                </MenuItem>
              </>
            )}
          </Menu>
        </div>

      <div ref={wrapRef} className="relative min-h-0 flex-1 overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="absolute inset-0 h-full w-full touch-none select-none"
          onPointerDown={onBackgroundDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          data-plan
          data-room={`${plan.width}x${plan.height}`}
        >
          <defs>
            <pattern id="pi-plan-grid" width={50} height={50} patternUnits="userSpaceOnUse">
              <circle cx={0} cy={0} r={2.2} fill="#e3dad4" />
            </pattern>
          </defs>
          {roomPrims(plan).map((p, k) => (
            <PrimView key={k} p={p} />
          ))}
          <rect x={5} y={5} width={plan.width - 10} height={plan.height - 10} fill="url(#pi-plan-grid)" pointerEvents="none" />

          {sortForDrawing(plan.items).map((item) => {
            const fill = fillOf(item);
            const seatsHere = isTable(item.kind) ? tableGeometry(item).chairs.length : 0;
            const over = !!fill && fill.people > seatsHere;
            const label = isTable(item.kind)
              ? `${item.table ? tableLabel(item.table) : itemName(item)}, ${plural(seatsHere, "lugar", "lugares")}`
              : (item.label ?? itemName(item));
            return (
              <g
                key={item.id}
                data-plan-item={item.id}
                data-kind={item.kind}
                data-pos={`${Math.round(item.x)},${Math.round(item.y)}`}
                data-table={isTable(item.kind) ? (item.table ?? "") : undefined}
                data-plan-count={fill ? `${fill.people}/${seatsHere}` : undefined}
                data-plan-over={over || undefined}
                aria-label={label}
                className="cursor-move"
                onPointerDown={(e) => onItemDown(e, item.id)}
                onDoubleClick={() => isTable(item.kind) && setTimeout(() => document.getElementById("plan-table-name")?.focus(), 0)}
              >
                <path d={`M ${itemCorners(item, 4).map((c) => c.join(" ")).join(" L ")} Z`} fill="transparent" />
                {itemPrims(item, fill).map((p, k) => (
                  <PrimView key={k} p={p} />
                ))}
              </g>
            );
          })}

          {/* Selection */}
          {selItems.map((i) => (
            <path
              key={i.id}
              d={`M ${itemCorners(i, 10).map((c) => c.join(" ")).join(" L ")} Z`}
              fill="none"
              stroke="#7b2142"
              strokeWidth={1.5 * upp}
              strokeDasharray={`${5 * upp} ${4 * upp}`}
              pointerEvents="none"
            />
          ))}
          {single && (
            <>
              {rotateArm && (
                <g>
                  <line x1={rotateArm.ax} y1={rotateArm.ay} x2={rotateArm.hx} y2={rotateArm.hy} stroke="#7b2142" strokeWidth={1.5 * upp} pointerEvents="none" />
                  <circle
                    cx={rotateArm.hx}
                    cy={rotateArm.hy}
                    r={handle}
                    fill="#fffdfb"
                    stroke="#7b2142"
                    strokeWidth={2 * upp}
                    className="cursor-grab"
                    data-rotate-handle
                    onPointerDown={(e) => startRotate(e, single.id)}
                  >
                    <title>Rodar (Shift: sem saltos de 15°)</title>
                  </circle>
                </g>
              )}
              {corners.map((c) => (
                <rect
                  key={`${c.sx}${c.sy}`}
                  x={c.x - handle * 0.8}
                  y={c.y - handle * 0.8}
                  width={handle * 1.6}
                  height={handle * 1.6}
                  rx={2 * upp}
                  fill="#fffdfb"
                  stroke="#7b2142"
                  strokeWidth={2 * upp}
                  className="cursor-nwse-resize"
                  data-resize-handle={`${c.sx},${c.sy}`}
                  onPointerDown={(e) => startResize(e, c.id, c.sx, c.sy)}
                />
              ))}
            </>
          )}

          {/* Room size */}
          {(
            [
              ["e", plan.width, plan.height / 2, "cursor-ew-resize"],
              ["s", plan.width / 2, plan.height, "cursor-ns-resize"],
              ["se", plan.width, plan.height, "cursor-nwse-resize"],
            ] as const
          ).map(([edge, x, y, cursor]) => (
            <rect
              key={edge}
              x={x - handle}
              y={y - handle}
              width={handle * 2}
              height={handle * 2}
              rx={handle * 0.4}
              fill="#2b2126"
              className={cursor}
              data-room-handle={edge}
              onPointerDown={(e) => {
                setView(vb); // keep the view still while the room changes size
                begin(e, { kind: "room", edge, base: plan, moved: false });
              }}
            >
              <title>Arraste para mudar o tamanho da sala</title>
            </rect>
          ))}

          {guides?.x !== undefined && <line x1={guides.x} y1={0} x2={guides.x} y2={plan.height} stroke="#7b2142" strokeWidth={1 * upp} data-plan-guide />}
          {guides?.y !== undefined && <line x1={0} y1={guides.y} x2={plan.width} y2={guides.y} stroke="#7b2142" strokeWidth={1 * upp} data-plan-guide />}
          {marquee && (
            <rect
              x={marquee.x0}
              y={marquee.y0}
              width={marquee.x1 - marquee.x0}
              height={marquee.y1 - marquee.y0}
              fill="rgba(123,33,66,0.06)"
              stroke="#7b2142"
              strokeWidth={1 * upp}
              strokeDasharray={`${4 * upp} ${3 * upp}`}
            />
          )}
        </svg>

        {plan.items.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="rounded-2xl bg-paper/90 px-5 py-3 text-center text-sm text-muted shadow-float">
              Escolha mesas e espaços à esquerda.
              <br />
              Depois arraste-os para o sítio. Os cantos escuros mudam o tamanho da sala.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="absolute right-3 top-3 max-w-xs rounded-xl bg-danger px-3 py-2 text-sm text-white shadow-float">
            {error}
          </p>
        )}

      </div>

        {/* Summary */}
        {plan.items.length > 0 && (
          <div className="max-h-[35%] shrink-0 overflow-y-auto border-t border-hairline bg-paper/80 px-4 py-2.5 text-sm" data-plan-summary>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <p className="font-medium" data-plan-seats={seats}>
                {plural(tables.length, "mesa", "mesas")}, {plural(seats, "lugar", "lugares")}
                {hostTables.length > 0 && <span className="font-normal text-muted"> e a mesa de honra</span>}
              </p>
              {tableCol && seated.size > 0 && (
                <p className={peopleSeated > seats ? "text-danger" : "text-muted"}>
                  {plural(peopleSeated, "pessoa", "pessoas")} com mesa na lista.{" "}
                  {peopleSeated > seats ? `Faltam ${seats ? peopleSeated - seats : peopleSeated} lugares.` : peopleSeated < seats ? `Sobram ${seats - peopleSeated}.` : "Lugares certos."}
                </p>
              )}
            </div>
            {overFull.length > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-danger">
                <span>Cheias demais:</span>
                {overFull.map((t) => (
                  <button key={t.id} onClick={() => setSelected(new Set([t.id]))} className="rounded-lg bg-danger/10 px-2 py-0.5 font-medium hover:bg-danger/20">
                    {tableLabel(t.table)}
                  </button>
                ))}
              </p>
            )}
            {missing.size > 0 && (
              <div className="mt-2 border-t border-hairline pt-2" data-plan-missing={missing.size}>
                <p className="text-muted">
                  Na lista mas fora da planta: {[...missing.values()].slice(0, 6).map((s) => s.label).join(", ")}
                  {missing.size > 6 ? ` e mais ${missing.size - 6}` : ""}.
                </p>
                <button onClick={placeMissing} className={`${ui.secondary} mt-2 py-1.5`}>
                  Pôr {missing.size === 1 ? "a mesa" : `as ${missing.size} mesas`} na planta
                </button>
              </div>
            )}
            {!tableCol && <p className={`${ui.hint} mt-1`}>Com a coluna «Mesa» na lista, cada mesa mostra quantas pessoas lá ficam.</p>}
          </div>
        )}
      </div>

      {/* Settings of the selection */}
      {selItems.length > 0 && (
        <aside className="pi-slide-in flex w-[290px] shrink-0 flex-col overflow-y-auto border-l border-hairline bg-paper" data-plan-panel>
          {single ? (
            isTable(single.kind) ? (
              <TablePanel
                key={single.id}
                item={single}
                plan={plan}
                seated={tableCol ? seated : null}
                list={list}
                nameColumn={nameColumn}
                onPatch={(patch, key) => patchItem(single.id, patch, key)}
                onRename={(v) => renameTable(single, v)}
                onOpenTable={onOpenTable}
                onRotate={rotateBy}
              />
            ) : (
              <ZonePanel key={single.id} item={single} onPatch={(patch, key) => patchItem(single.id, patch, key)} onRotate={rotateBy} />
            )
          ) : (
            <div className="space-y-4 p-5">
              <p className="font-display text-[22px] font-semibold">{plural(selItems.length, "elemento", "elementos")}</p>
              <div>
                <p className={ui.label}>Alinhar</p>
                <div className="mt-1.5 grid grid-cols-4 gap-1">
                  {(
                    [
                      ["left", <AlignStartVertical key="l" size={16} />, "À esquerda"],
                      ["hcenter", <AlignCenterVertical key="hc" size={16} />, "Ao centro (na horizontal)"],
                      ["right", <AlignEndVertical key="r" size={16} />, "À direita"],
                      ["hspace", <AlignHorizontalDistributeCenter key="hs" size={16} />, "Espaçar na horizontal"],
                      ["top", <AlignStartHorizontal key="t" size={16} />, "Em cima"],
                      ["vcenter", <AlignCenterHorizontal key="vc" size={16} />, "Ao meio (na vertical)"],
                      ["bottom", <AlignEndHorizontal key="b" size={16} />, "Em baixo"],
                      ["vspace", <AlignVerticalDistributeCenter key="vs" size={16} />, "Espaçar na vertical"],
                    ] as [Align, ReactNode, string][]
                  ).map(([how, icon, name]) => (
                    <button
                      key={how}
                      onClick={() => align(how)}
                      disabled={(how === "hspace" || how === "vspace") && selItems.length < 3}
                      className={`${ui.icon} w-full border border-hairline bg-white`}
                      aria-label={name}
                      title={name}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>
              <RotateButtons onRotate={rotateBy} />
              <p className={ui.hint}>Arraste um deles para mover todos. Shift + clique junta ou tira da seleção.</p>
            </div>
          )}
          <div className="mt-auto flex gap-2 border-t border-hairline p-4">
            <button onClick={duplicate} className={`${ui.secondary} flex-1`} title="Ctrl+D">
              <Copy size={15} /> Duplicar
            </button>
            <button onClick={remove} className={`${ui.secondary} flex-1 border-danger/30 text-danger hover:border-danger/50`} title="Delete">
              <Trash2 size={15} /> Apagar
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-hairline p-4">
      <h3 className="mb-2.5 text-[13px] font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

const SHORT: Record<string, string> = { "Mesa redonda": "Redonda", "Mesa retangular": "Retangular", "Mesa quadrada": "Quadrada" };

function PaletteButton({ label, hint, onClick, children }: { label: string; hint: string; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1 rounded-xl border border-hairline bg-white p-2 text-center transition-colors hover:border-wine/40" aria-label={label}>
      {children}
      <span className="text-[12px] font-medium leading-tight">{SHORT[label] ?? label}</span>
      <span className="text-[11px] leading-none text-muted">{hint}</span>
    </button>
  );
}

function RotateButtons({ onRotate }: { onRotate: (deg: number) => void }) {
  return (
    <div>
      <p className={ui.label}>Rodar</p>
      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
        <button className={`${ui.secondary} px-2`} onClick={() => onRotate(-15)} aria-label="Rodar 15° para a esquerda">
          <RotateCcw size={15} /> 15°
        </button>
        <button className={`${ui.secondary} px-2`} onClick={() => onRotate(15)} aria-label="Rodar 15° para a direita">
          <RotateCw size={15} /> 15°
        </button>
        <button className={`${ui.secondary} px-2`} onClick={() => onRotate(90)} aria-label="Rodar 90°">
          90°
        </button>
      </div>
    </div>
  );
}

function TablePanel({
  item,
  plan,
  seated,
  list,
  nameColumn,
  onPatch,
  onRename,
  onOpenTable,
  onRotate,
}: {
  item: PlanItem;
  plan: FloorPlan;
  /** Null when the list has no table column. */
  seated: Map<string, Seated> | null;
  list: GuestList;
  nameColumn: string;
  onPatch: (patch: Partial<PlanItem>, key?: string) => void;
  onRename: (value: string) => boolean;
  onOpenTable: (key: string) => void;
  onRotate: (deg: number) => void;
}) {
  const kind = item.kind as TableKind;
  const def = TABLES[kind];
  const seats = tableGeometry(item).chairs.length;
  const [name, setName] = useState(item.table ?? "");
  const key = tableKey(item.table);
  const here = seated?.get(key);
  const twin = key && plan.items.some((o) => o.id !== item.id && isTable(o.kind) && tableKey(o.table) === key);
  const people = here?.people ?? 0;
  const setSeats = (n: number) => onPatch({ seats: clamp(n, def.min, def.max) }, `seats-${item.id}`);
  const rename = (v: string) => {
    if (!onRename(v)) setName(item.table ?? "");
  };

  return (
    <div className="space-y-5 p-5">
      <p className="font-display text-[22px] font-semibold leading-tight">{def.name}</p>

      <label className={ui.label}>
        Mesa
        <TablePicker
          value={name}
          onChange={setName}
          onPick={(v) => {
            setName(v);
            rename(v);
          }}
          options={[...(seated ?? new Map<string, Seated>())]
            .filter(([k]) => !plan.items.some((o) => o.id !== item.id && isTable(o.kind) && tableKey(o.table) === k))
            .map(([k, t]) => ({ key: k, value: t.value, label: t.label, people: t.people, seats }))}
          need={0}
          current={key}
          openOnFocus
          inputProps={{
            id: "plan-table-name",
            placeholder: "Ex.: 4 ou Noivos",
            className: `${ui.input} mt-1.5`,
            onBlur: () => rename(name),
            onKeyDown: (e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur(),
          }}
        />
      </label>
      <p className={`${ui.hint} -mt-4`}>Escolha uma mesa da lista ou escreva um nome novo. Mudar o nome muda também a mesa dos convidados.</p>
      {twin && <p className="text-[13px] text-danger">Há outra mesa com «{item.table}» na planta.</p>}

      {kind !== "head" && (
        <div>
          <p className={ui.label}>Forma</p>
          <div className="mt-1.5">
            <Segmented<TableKind>
              label="Forma da mesa"
              value={kind}
              onChange={(k) => onPatch({ kind: k, seats: clamp(item.seats ?? def.seats, TABLES[k].min, TABLES[k].max), ends: k === "rect" ? (item.ends ?? true) : item.ends })}
              options={[
                { value: "round", label: "Redonda" },
                { value: "rect", label: "Retangular" },
                { value: "square", label: "Quadrada" },
              ]}
            />
          </div>
        </div>
      )}

      <div>
        <p className={ui.label}>Lugares</p>
        <div className="mt-1.5 flex items-center gap-2">
          <button className={`${ui.secondary} h-9 w-9 px-0`} onClick={() => setSeats(seats - (kind === "square" ? 4 : 1))} disabled={seats <= def.min} aria-label="Menos um lugar">
            −
          </button>
          <input
            aria-label="Lugares"
            inputMode="numeric"
            value={seats}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
              if (n) setSeats(n);
            }}
            className={`${ui.input} w-16 text-center tabular-nums`}
          />
          <button className={`${ui.secondary} h-9 w-9 px-0`} onClick={() => setSeats(seats + (kind === "square" ? 4 : 1))} disabled={seats >= def.max} aria-label="Mais um lugar">
            +
          </button>
        </div>
        {kind === "rect" && (
          <label className="mt-2.5 flex items-center gap-2 text-[13px] text-ink/80">
            <input type="checkbox" checked={!!item.ends} onChange={(e) => onPatch({ ends: e.target.checked })} />
            Uma cadeira em cada ponta
          </label>
        )}
      </div>

      <RotateButtons onRotate={onRotate} />

      {kind === "head" && !here && (
        <div className="rounded-2xl border border-hairline bg-white p-4" data-host-table>
          <p className="text-sm font-medium">A mesa dos anfitriões</p>
          <p className={`${ui.hint} mt-1`}>Não precisa de convidados da lista: não conta nos lugares nem aparece nas Mesas.</p>
        </div>
      )}
      {seated && (kind !== "head" || here) && (
        <div className="rounded-2xl border border-hairline bg-white p-4" data-plan-guests={here?.rows.length ?? 0}>
          <p className={`text-sm font-medium ${people > seats ? "text-danger" : ""}`}>
            {here ? `${plural(people, "pessoa", "pessoas")} em ${plural(seats, "lugar", "lugares")}` : "Ainda ninguém nesta mesa"}
          </p>
          {people > seats && <p className="mt-0.5 text-[13px] text-danger">Faltam {people - seats} {people - seats === 1 ? "lugar" : "lugares"}: ponha mais lugares ou mude convidados de mesa.</p>}
          {here ? (
            <>
              <ul className="mt-2 border-t border-hairline pt-2">
                {here.rows.slice(0, 10).map((i) => (
                  <li key={i} className="truncate py-0.5 text-[13px]">
                    {list.rows[i][nameColumn] || "Sem nome"}
                  </li>
                ))}
              </ul>
              {here.rows.length > 10 && <p className="text-[12px] text-muted">e mais {here.rows.length - 10}</p>}
              <button onClick={() => onOpenTable(key)} className={`${ui.ghost} -mx-3 mt-1 px-3 text-wine`}>
                Ver na lista
              </button>
            </>
          ) : (
            <p className={`${ui.hint} mt-1`}>{item.table ? `Na lista, escreva «${tableCellValue(item.table)}» na coluna «Mesa» de quem fica aqui.` : "Dê-lhe um número ou um nome."}</p>
          )}
        </div>
      )}
    </div>
  );
}

function ZonePanel({ item, onPatch, onRotate }: { item: PlanItem; onPatch: (patch: Partial<PlanItem>, key?: string) => void; onRotate: (deg: number) => void }) {
  const def = ZONES[item.kind as ZoneKind];
  return (
    <div className="space-y-5 p-5">
      <p className="font-display text-[22px] font-semibold leading-tight">{def.name}</p>
      <label className={ui.label}>
        Texto
        <input
          value={item.label ?? def.name}
          onChange={(e) => onPatch({ label: e.target.value }, `label-${item.id}`)}
          autoComplete="off"
          className={`${ui.input} mt-1.5`}
        />
      </label>
      <RotateButtons onRotate={onRotate} />
      <p className={ui.hint}>Arraste os quadrados dos cantos para mudar o tamanho.</p>
    </div>
  );
}

