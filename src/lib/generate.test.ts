import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { PDFDocument } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { FONTS } from "./fonts";
import { fontkit } from "./fontkit";
import { generatePdf, makeSamplePdf } from "./generate";
import { displayText, layoutField, layoutText } from "./layout";
import { snapMove, snapResize } from "./snap";
import { withFieldDefaults, type Design, type Field, type FontSet } from "./types";

const require = createRequire(import.meta.url);

const fonts: FontSet = {};
for (const f of FONTS) {
  const bytes = new Uint8Array(readFileSync(`public/fonts/${f.file}`));
  fonts[f.id] = { id: f.id, bytes, font: fontkit.create(bytes) };
}

const field = (over: Partial<Field> = {}): Field =>
  withFieldDefaults({
    id: "f1",
    label: "Nome",
    text: "Maria da Conceição Machava",
    x: 60,
    y: 300,
    w: 300,
    h: 44,
    fontId: "great-vibes",
    maxSize: 30,
    minSize: 10,
    color: "#3b2f2f",
    align: "center",
    ...over,
  });

type TextItem = import("pdfjs-dist/types/src/display/api").TextItem;
let pdfjs: typeof import("pdfjs-dist");

beforeAll(async () => {
  pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as typeof import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
});

async function textItems(bytes: Uint8Array): Promise<TextItem[]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  return content.items.filter((i): i is TextItem => "str" in i && i.str.trim() !== "");
}

const sampleDesign = async (): Promise<Design> => ({
  kind: "pdf",
  name: "sample",
  bytes: await makeSamplePdf(fonts),
  pageIndex: 0,
  widthPt: 419.53,
  heightPt: 595.28,
});

describe("layoutText: one line", () => {
  const font = fonts["great-vibes"].font;

  it("uses maxSize when the text fits", () => {
    const L = layoutText(font, "Ana", { x: 0, y: 0, w: 300, h: 60 }, { maxSize: 30, minSize: 10, align: "center" });
    expect(L.size).toBe(30);
    expect(L.lines).toHaveLength(1);
    expect(L.overflow).toBe(false);
  });

  it("shrinks long names to the box width", () => {
    const L = layoutText(
      font,
      "Maria da Conceição Fernandes Machava Mondlane",
      { x: 0, y: 0, w: 200, h: 60 },
      { maxSize: 30, minSize: 6, align: "center" },
    );
    expect(L.size).toBeLessThan(30);
    expect(L.lines[0].width).toBeLessThanOrEqual(200.0001);
    expect(L.overflow).toBe(false);
  });

  it("flags overflow when even minSize does not fit", () => {
    const L = layoutText(font, "Um nome muito comprido", { x: 0, y: 0, w: 40, h: 60 }, { maxSize: 30, minSize: 14, align: "center" });
    expect(L.overflow).toBe(true);
    expect(L.size).toBe(14);
  });

  it("aligns left, centre and right inside the box", () => {
    const box = { x: 100, y: 0, w: 300, h: 60 };
    const s = { maxSize: 20, minSize: 6 };
    const left = layoutText(font, "Ana", box, { ...s, align: "left" }).lines[0];
    const right = layoutText(font, "Ana", box, { ...s, align: "right" }).lines[0];
    const centre = layoutText(font, "Ana", box, { ...s, align: "center" }).lines[0];
    expect(left.x).toBe(100);
    expect(right.x + right.width).toBeCloseTo(400, 6);
    expect(centre.x + centre.width / 2).toBeCloseTo(250, 6);
  });

  it("places the line at the top, middle or bottom of the box", () => {
    const box = { x: 0, y: 100, w: 300, h: 100 };
    const s = { maxSize: 20, minSize: 6, align: "left" as const };
    const top = layoutText(font, "Ana", box, { ...s, vAlign: "top" }).lines[0].baseline;
    const mid = layoutText(font, "Ana", box, { ...s, vAlign: "middle" }).lines[0].baseline;
    const bottom = layoutText(font, "Ana", box, { ...s, vAlign: "bottom" }).lines[0].baseline;
    expect(top).toBeLessThan(mid);
    expect(mid).toBeLessThan(bottom);
    expect(mid - top).toBeCloseTo(bottom - mid, 6);
  });

  it("letter spacing widens the line by (letters − 1) × spacing", () => {
    const box = { x: 0, y: 0, w: 400, h: 60 };
    const plain = layoutText(font, "MESA", box, { maxSize: 20, minSize: 6, align: "left" });
    const spaced = layoutText(font, "MESA", box, { maxSize: 20, minSize: 6, align: "left", letterSpacing: 200 });
    expect(spaced.spacing).toBeCloseTo(4, 6); // 200/1000 × 20 pt
    expect(spaced.lines[0].width - plain.lines[0].width).toBeCloseTo(3 * 4, 6);
  });
});

describe("layoutText: wrap", () => {
  const font = fonts.prata.font;
  const msg = "Com muito carinho esperamos por vós neste dia tão especial";

  it("wraps onto several lines before shrinking", () => {
    const L = layoutText(font, msg, { x: 0, y: 0, w: 200, h: 80 }, { maxSize: 14, minSize: 6, align: "center", fit: "wrap", maxLines: 3 });
    expect(L.lines.length).toBeGreaterThan(1);
    expect(L.lines.length).toBeLessThanOrEqual(3);
    expect(L.lines.every((l) => l.width <= 200.0001)).toBe(true);
    expect(L.lines.map((l) => l.text).join(" ")).toBe(msg);
    expect(L.lines[1].baseline - L.lines[0].baseline).toBeCloseTo(L.size * 1.2, 6);
  });

  it("shrinks when maxLines is not enough", () => {
    const two = layoutText(font, msg, { x: 0, y: 0, w: 200, h: 80 }, { maxSize: 14, minSize: 4, align: "center", fit: "wrap", maxLines: 2 });
    const three = layoutText(font, msg, { x: 0, y: 0, w: 200, h: 80 }, { maxSize: 14, minSize: 4, align: "center", fit: "wrap", maxLines: 3 });
    expect(two.lines.length).toBeLessThanOrEqual(2);
    expect(two.size).toBeLessThan(three.size);
    expect(two.overflow).toBe(false);
  });
});

describe("displayText", () => {
  it("adds prefix and suffix only around a value, then uppercases", () => {
    const f = { prefix: "Mesa ", suffix: "", uppercase: false };
    expect(displayText(f, "4")).toBe("Mesa 4");
    expect(displayText(f, "  ")).toBe("");
    expect(displayText({ prefix: "", suffix: " convidados", uppercase: true }, "conceição")).toBe("CONCEIÇÃO CONVIDADOS");
  });
});

describe("snapping", () => {
  const page = { w: 400, h: 600 };

  it("snaps a box's centre to the page centre and shows the guide", () => {
    const r = snapMove({ x: 148, y: 50, w: 100, h: 20 }, [], page, 4);
    expect(r.x).toBe(150);
    expect(r.guides.v).toEqual([200]);
    expect(r.y).toBe(50);
    expect(r.guides.h).toEqual([]);
  });

  it("snaps to another field's edge and leaves far boxes alone", () => {
    const other = { x: 50, y: 300, w: 120, h: 30 };
    expect(snapMove({ x: 52, y: 100, w: 80, h: 20 }, [other], page, 4).x).toBe(50);
    expect(snapMove({ x: 70, y: 100, w: 80, h: 20 }, [other], page, 4).x).toBe(70);
    expect(snapResize({ x: 10, y: 297, w: 157, h: 30 }, [other], page, 4)).toMatchObject({ w: 160, h: 33 });
  });
});

describe("generatePdf", () => {
  it("draws the name exactly where the preview puts it, with accents intact", async () => {
    const design = await sampleDesign();
    const f = field();
    const out = await generatePdf(design, [f], fonts);

    const line = layoutField(fonts[f.fontId].font, f, f.text).lines[0];
    const item = (await textItems(out)).find((i) => i.str.includes("Machava"));
    expect(item?.str).toBe("Maria da Conceição Machava");
    const [, , , , x, y] = item!.transform;
    // 0.01 pt ≈ 0.004 mm: far inside the 1 mm target.
    expect(x).toBeCloseTo(line.x, 2);
    expect(y).toBeCloseTo(design.heightPt - line.baseline, 2);
  });

  it("respects a CropBox that does not start at (0, 0)", async () => {
    const src = await PDFDocument.create();
    const page = src.addPage([500, 700]);
    page.setCropBox(30, 50, 400, 580);
    const design: Design = { kind: "pdf", name: "crop", bytes: await src.save(), pageIndex: 0, widthPt: 400, heightPt: 580 };
    const f = field({ fontId: "lato", text: "João", x: 20, y: 40, w: 200, h: 30, align: "left" });

    const out = await generatePdf(design, [f], fonts);
    const line = layoutField(fonts.lato.font, f, f.text).lines[0];
    const item = (await textItems(out)).find((i) => i.str === "João");
    const [, , , , x, y] = item!.transform;
    expect(x).toBeCloseTo(30 + line.x, 2);
    expect(y).toBeCloseTo(50 + 580 - line.baseline, 2);
  });

  it("prints prefix + uppercase + letter spacing as previewed", async () => {
    const design = await sampleDesign();
    const f = field({ fontId: "prata", text: "4", prefix: "Mesa ", uppercase: true, letterSpacing: 150, maxSize: 14 });
    const out = await generatePdf(design, [f], fonts);
    const L = layoutField(fonts.prata.font, f, f.text);
    // pdf.js reads widely spaced letters as "M E S A 4" when extracting text; the drawing is what matters.
    const item = (await textItems(out)).find((i) => i.str.replace(/ /g, "") === "MESA4");
    expect(item).toBeDefined();
    expect(item!.transform[4]).toBeCloseTo(L.lines[0].x, 2);
    expect(item!.width).toBeCloseTo(L.lines[0].width, 2);
  });

  it("prints every wrapped line at its previewed baseline", async () => {
    const design = await sampleDesign();
    const f = field({
      fontId: "prata",
      text: "Com muito carinho esperamos por vós neste dia",
      fit: "wrap",
      maxLines: 3,
      w: 180,
      h: 70,
      maxSize: 14,
    });
    const out = await generatePdf(design, [f], fonts);
    const L = layoutField(fonts.prata.font, f, f.text);
    const items = await textItems(out);
    expect(L.lines.length).toBeGreaterThan(1);
    for (const line of L.lines) {
      const item = items.find((i) => i.str === line.text);
      expect(item, line.text).toBeDefined();
      expect(item!.transform[4]).toBeCloseTo(line.x, 2);
      expect(item!.transform[5]).toBeCloseTo(design.heightPt - line.baseline, 2);
    }
  });

  it("skips empty fields", async () => {
    const out = await generatePdf(await sampleDesign(), [field({ text: "   " })], fonts);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
});
