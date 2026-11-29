import { describe, expect, it } from "vitest";
import {
  addItems,
  alignItems,
  cleanPlan,
  duplicateItems,
  itemBounds,
  itemPrims,
  makeItem,
  nextTableNumber,
  overlaps,
  ROOM_TEMPLATES,
  seatCount,
  TABLE_SETS,
  tableFor,
  tableGeometry,
  tableText,
  type FloorPlan,
} from "./floorplan";
import { floorPlanPdf } from "./floorplanPdf";
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";

const font = (f: string) => new Uint8Array(readFileSync(`public/fonts/${f}`));

describe("table geometry", () => {
  it.each([
    ["round", 8, undefined, 8],
    ["round", 12, undefined, 12],
    ["square", 4, undefined, 4],
    ["square", 8, undefined, 8],
    ["rect", 10, true, 10],
    ["rect", 10, false, 10],
    ["head", 6, undefined, 6],
  ] as const)("%s with %i seats has that many chairs", (kind, seats, ends, chairs) => {
    expect(tableGeometry({ kind, seats, ends }).chairs).toHaveLength(chairs);
  });

  it("puts one chair at each end of a rectangular table only when asked", () => {
    const withEnds = tableGeometry({ kind: "rect", seats: 10, ends: true });
    const without = tableGeometry({ kind: "rect", seats: 10, ends: false });
    expect(withEnds.chairs.filter((c) => c.angle === 90 || c.angle === 270)).toHaveLength(2);
    expect(without.chairs.every((c) => c.angle === 0 || c.angle === 180)).toBe(true);
    expect(without.w).toBeGreaterThan(withEnds.w); // more chairs per side, so longer
  });

  it("seats the head table on one side only, facing the room", () => {
    expect(tableGeometry({ kind: "head", seats: 8 }).chairs.every((c) => c.y < 0 && c.angle === 0)).toBe(true);
  });

  it("grows round tables with their chairs and keeps chairs off the table", () => {
    const small = tableGeometry({ kind: "round", seats: 6 });
    const big = tableGeometry({ kind: "round", seats: 12 });
    expect(big.w).toBeGreaterThan(small.w);
    for (const c of big.chairs) expect(Math.hypot(c.x, c.y)).toBeGreaterThan(big.w / 2);
  });

  it("keeps the seats within each shape's limits", () => {
    expect(tableGeometry({ kind: "round", seats: 40 }).chairs).toHaveLength(16);
    expect(tableGeometry({ kind: "square", seats: 1 }).chairs).toHaveLength(4);
  });
});

describe("editing the plan", () => {
  const empty = (): FloorPlan => ({ width: 2400, height: 1600, items: [] });

  it("numbers new tables with the first free number", () => {
    let plan = empty();
    for (let i = 0; i < 3; i++) plan = addItems(plan, [makeItem("round")]).plan;
    expect(plan.items.map(tableText)).toEqual(["1", "2", "3"]);
    plan = { ...plan, items: plan.items.filter((t) => t.table !== "2") };
    expect(nextTableNumber(plan.items)).toBe(2);
  });

  it("places new items where nothing else is", () => {
    let plan = empty();
    for (let i = 0; i < 8; i++) plan = addItems(plan, [makeItem(i % 2 ? "round" : "dance")]).plan;
    const boxes = plan.items.map((i) => itemBounds(i));
    for (let a = 0; a < boxes.length; a++)
      for (let b = a + 1; b < boxes.length; b++) expect(overlaps(boxes[a], boxes[b])).toBe(false);
    for (const b of boxes) {
      expect(b.x0).toBeGreaterThanOrEqual(0);
      expect(b.x1).toBeLessThanOrEqual(2400);
    }
  });

  it("adds a set of tables as one block, numbered in order", () => {
    const set = TABLE_SETS.find((s) => s.id === "grid6")!;
    const { plan, ids } = addItems(empty(), set.make());
    expect(ids).toHaveLength(6);
    expect(plan.items.map(tableText)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(seatCount(plan)).toBe(60);
  });

  it("duplicates with a new table number and keeps the head table's name", () => {
    const base = addItems(empty(), [makeItem("round"), makeItem("head")]).plan;
    const { plan } = duplicateItems(base, new Set(base.items.map((i) => i.id)));
    expect(plan.items.map(tableText)).toEqual(["1", "Mesa de honra", "2", "Mesa de honra"]);
  });

  it("aligns and spaces items", () => {
    const a = makeItem("cake", { x: 100, y: 100 });
    const b = makeItem("cake", { x: 400, y: 300 });
    const c = makeItem("cake", { x: 1000, y: 200 });
    const plan = { ...empty(), items: [a, b, c] };
    const top = alignItems(plan, new Set([a.id, b.id, c.id]), "top");
    expect(new Set(top.items.map((i) => i.y))).toEqual(new Set([100]));
    const spaced = alignItems(plan, new Set([a.id, b.id, c.id]), "hspace");
    expect(spaced.items.map((i) => i.x)).toEqual([100, 550, 1000]);
  });

  it("sizes a table for the people at it", () => {
    expect(tableFor(5, "3")).toMatchObject({ kind: "round", seats: 8, table: "3" });
    expect(tableFor(11, "4")).toMatchObject({ kind: "round", seats: 12 });
    expect(tableFor(20, "Noivos")).toMatchObject({ kind: "rect", seats: 22, ends: true });
  });
});

describe("drawing", () => {
  it("shows people out of chairs and marks a full table in red", () => {
    const t = makeItem("round", { seats: 8, table: "4" });
    const texts = (people: number) => itemPrims(t, { people }).filter((p) => p.t === "text");
    expect(texts(6).map((p) => p.t === "text" && p.text)).toEqual(["4", "6/8"]);
    expect(texts(9).some((p) => p.t === "text" && p.color === "#9b1c1c")).toBe(true);
    expect(itemPrims(t).filter((p) => p.t === "text")).toHaveLength(1); // no list: just the number
  });

  it("gives every template room for what it holds, without overlaps", () => {
    for (const t of ROOM_TEMPLATES) {
      const plan = t.make();
      const boxes = plan.items.map((i) => itemBounds(i));
      for (const b of boxes) {
        expect(b.x0, `${t.id}`).toBeGreaterThanOrEqual(0);
        expect(b.y0, `${t.id}`).toBeGreaterThanOrEqual(0);
        expect(b.x1, `${t.id}`).toBeLessThanOrEqual(plan.width);
        expect(b.y1, `${t.id}`).toBeLessThanOrEqual(plan.height);
      }
      for (let a = 0; a < boxes.length; a++)
        for (let b = a + 1; b < boxes.length; b++) expect(overlaps(boxes[a], boxes[b]), `${t.id}: ${plan.items[a].kind} / ${plan.items[b].kind}`).toBe(false);
    }
  });

  it("reads back only valid plans", () => {
    expect(cleanPlan(null)).toBeNull();
    expect(cleanPlan({ width: 0, height: 10, items: [] })).toBeNull();
    const p = cleanPlan({ width: 100, height: 100, items: [{ kind: "round", x: 1, y: 2 }, { kind: "spaceship", x: 1, y: 1 }] });
    expect(p?.items).toHaveLength(1);
    expect(p?.items[0].rotation).toBe(0);
  });

  it("makes a one-page PDF, landscape for a wide room, with the guest list appended", async () => {
    const plan = ROOM_TEMPLATES.find((t) => t.id === "classic")!.make();
    const fonts = { serif: font("Prata-Regular.ttf"), sans: font("Lato-Regular.ttf"), bold: font("Lato-Bold.ttf") };
    const bytes = await floorPlanPdf(plan, { title: "Casamento", paper: "a4", fillOf: () => ({ people: 9 }), fonts });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeGreaterThan(height);

    const extra = await PDFDocument.create();
    extra.addPage();
    extra.addPage();
    const withList = await PDFDocument.load(await floorPlanPdf(plan, { title: "", paper: "a3", fillOf: () => null, fonts, appendix: await extra.save() }));
    expect(withList.getPageCount()).toBe(3);
  });
});
