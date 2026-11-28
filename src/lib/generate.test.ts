import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { PDFDocument } from "pdf-lib";
import { beforeAll, describe, expect, it } from "vitest";
import { FONTS } from "./fonts";
import { fontkit } from "./fontkit";
import { generatePdf, makeSamplePdf } from "./generate";
import { layoutLine } from "./layout";
import type { Design, Field, FontSet } from "./types";

const require = createRequire(import.meta.url);

const fonts: FontSet = {};
for (const f of FONTS) {
  const bytes = new Uint8Array(readFileSync(`public/fonts/${f.file}`));
  fonts[f.id] = { id: f.id, bytes, font: fontkit.create(bytes) };
}

const field = (over: Partial<Field> = {}): Field => ({
  id: "f1",
  label: "Nome",
  text: "Maria da Conceição Machava",
  column: null,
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

describe("layoutLine", () => {
  const font = fonts["great-vibes"].font;

  it("uses maxSize when the text fits", () => {
    const L = layoutLine(font, "Ana", { x: 0, y: 0, w: 300, h: 60 }, { maxSize: 30, minSize: 10, align: "center" });
    expect(L.size).toBe(30);
    expect(L.overflow).toBe(false);
  });

  it("shrinks long names to the box width", () => {
    const L = layoutLine(
      font,
      "Maria da Conceição Fernandes Machava Mondlane",
      { x: 0, y: 0, w: 200, h: 60 },
      { maxSize: 30, minSize: 6, align: "center" },
    );
    expect(L.size).toBeLessThan(30);
    expect(L.width).toBeLessThanOrEqual(200.0001);
    expect(L.overflow).toBe(false);
  });

  it("flags overflow when even minSize does not fit", () => {
    const L = layoutLine(font, "Um nome muito comprido", { x: 0, y: 0, w: 40, h: 60 }, { maxSize: 30, minSize: 14, align: "center" });
    expect(L.overflow).toBe(true);
    expect(L.size).toBe(14);
  });

  it("aligns left, centre and right inside the box", () => {
    const box = { x: 100, y: 0, w: 300, h: 60 };
    const s = { maxSize: 20, minSize: 6 };
    const left = layoutLine(font, "Ana", box, { ...s, align: "left" });
    const right = layoutLine(font, "Ana", box, { ...s, align: "right" });
    const centre = layoutLine(font, "Ana", box, { ...s, align: "center" });
    expect(left.x).toBe(100);
    expect(right.x + right.width).toBeCloseTo(400, 6);
    expect(centre.x + centre.width / 2).toBeCloseTo(250, 6);
  });
});

describe("generatePdf", () => {
  it("draws the name exactly where the preview puts it, with accents intact", async () => {
    const bytes = await makeSamplePdf(fonts);
    const design: Design = { kind: "pdf", name: "sample", bytes, pageIndex: 0, widthPt: 419.53, heightPt: 595.28 };
    const f = field();
    const out = await generatePdf(design, [f], fonts);

    const L = layoutLine(fonts[f.fontId].font, f.text, f, f);
    const item = (await textItems(out)).find((i) => i.str.includes("Machava"));
    expect(item?.str).toBe("Maria da Conceição Machava");
    const [, , , , x, y] = item!.transform;
    // 0.01 pt ≈ 0.004 mm: far inside the 1 mm target.
    expect(x).toBeCloseTo(L.x, 2);
    expect(y).toBeCloseTo(design.heightPt - L.baseline, 2);
  });

  it("respects a CropBox that does not start at (0, 0)", async () => {
    const src = await PDFDocument.create();
    const page = src.addPage([500, 700]);
    page.setCropBox(30, 50, 400, 580);
    const bytes = await src.save();
    const design: Design = { kind: "pdf", name: "crop", bytes, pageIndex: 0, widthPt: 400, heightPt: 580 };
    const f = field({ fontId: "lato", text: "João", x: 20, y: 40, w: 200, h: 30, align: "left" });

    const out = await generatePdf(design, [f], fonts);
    const L = layoutLine(fonts.lato.font, f.text, f, f);
    const item = (await textItems(out)).find((i) => i.str === "João");
    const [, , , , x, y] = item!.transform;
    expect(x).toBeCloseTo(30 + L.x, 2);
    expect(y).toBeCloseTo(50 + 580 - L.baseline, 2);
  });

  it("skips empty fields", async () => {
    const bytes = await makeSamplePdf(fonts);
    const design: Design = { kind: "pdf", name: "sample", bytes, pageIndex: 0, widthPt: 419.53, heightPt: 595.28 };
    const out = await generatePdf(design, [field({ text: "   " })], fonts);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
});
