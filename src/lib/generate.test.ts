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

describe("image fields", () => {
  // A 2×1 red PNG: the picture is twice as wide as it is tall.
  const PNG_2x1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAOAgH/2bl8MAAAAABJRU5ErkJggg==";

  it("draws the picture whole and centred inside its box, the same on every invite", async () => {
    const design = await sampleDesign();
    const f = field({ id: "img", kind: "image", label: "Imagem", text: "", image: PNG_2x1, imageRatio: 2, x: 50, y: 100, w: 100, h: 100 });
    const out = await generatePdf(design, [f], fonts);
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    const ops = await (await doc.getPage(1)).getOperatorList();
    const at = ops.fnArray.indexOf(pdfjs.OPS.paintImageXObject);
    expect(at).toBeGreaterThan(0);
    // pdf-lib writes translate, rotate, scale… as separate transforms: combine them.
    let m = [1, 0, 0, 1, 0, 0];
    for (let i = ops.fnArray.lastIndexOf(pdfjs.OPS.save, at); i < at; i++) {
      if (ops.fnArray[i] !== pdfjs.OPS.transform) continue;
      const [a, b, c, d, e, f2] = ops.argsArray[i] as number[];
      m = [a * m[0] + b * m[2], a * m[1] + b * m[3], c * m[0] + d * m[2], c * m[1] + d * m[3], e * m[0] + f2 * m[2] + m[4], e * m[1] + f2 * m[3] + m[5]];
    }
    const [w, , , h, x, y] = m.map((v) => Math.round(v * 100) / 100);
    // 2:1 in a 100×100 box → 100×50, vertically centred.
    expect([w, h, x]).toEqual([100, 50, 50]);
    expect(y).toBeCloseTo(design.heightPt - 100 - 25 - 50, 2);
  });

  it("an image field has no text value", () => {
    expect(displayText({ prefix: "", suffix: "" , uppercase: false }, "")).toBe("");
  });
});

describe("Válido para N pessoas", () => {
  const f = { prefix: "Válido para ", suffix: " pessoas", suffixOne: " pessoa", uppercase: false };
  it("uses the singular for 1 and hides the text without a number", () => {
    expect(displayText(f, "2")).toBe("Válido para 2 pessoas");
    expect(displayText(f, "1")).toBe("Válido para 1 pessoa");
    expect(displayText(f, "")).toBe("");
    expect(displayText({ ...f, suffixOne: "" }, "1")).toBe("Válido para 1 pessoas");
  });
});

describe("elements only on some invites", () => {
  it("fieldShows: by value (ignoring case and accents) or by any value", async () => {
    const { fieldShows, fieldsFor } = await import("./guests");
    const vip = field({ id: "v", showIf: { column: "VIP", value: "" } });
    const honra = field({ id: "h", showIf: { column: "Mesa", value: "honra" } });
    expect(fieldShows(vip, { VIP: "x" })).toBe(true);
    expect(fieldShows(vip, { VIP: " " })).toBe(false);
    expect(fieldShows(honra, { Mesa: "Honra" })).toBe(true);
    expect(fieldShows(honra, { Mesa: "4" })).toBe(false);
    expect(fieldShows(honra, null)).toBe(true); // no guest: shown while designing
    expect(fieldsFor([field(), vip, honra], { VIP: "", Mesa: "honra" }).map((f) => f.id)).toEqual(["f1", "h"]);
  });

  it("the batch leaves an element out of the invites it is not for", async () => {
    const { generateBatch } = await import("./generate");
    const design = await sampleDesign();
    const name = field({ column: "Nome" });
    const vip = field({ id: "v", label: "VIP", text: "Lugar reservado", column: null, y: 420, showIf: { column: "VIP", value: "" } });
    const rows = [{ Nome: "Ana", VIP: "x" }, { Nome: "João", VIP: "" }];
    const out = await generateBatch(design, [name, vip], fonts, rows, { format: "combined", pattern: "{Nome}" });
    const doc = await pdfjs.getDocument({ data: out.bytes.slice() }).promise;
    const text = async (n: number) =>
      (await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ");
    expect(await text(1)).toContain("Lugar reservado");
    expect(await text(2)).not.toContain("Lugar reservado");
  });
});

describe("Link element", () => {
  it("prints its own text with the guest's link behind it", async () => {
    const { valuesFor } = await import("./guests");
    const { LINK_COLUMN } = await import("./qr");
    const link = field({ id: "l", label: "Link", text: "Confirmar presença", link: true, fontId: "prata", maxSize: 14 });
    const row = { Nome: "Ana", Link: "x", [LINK_COLUMN]: "https://exemplo.co.mz/r/abc" };
    const values = valuesFor([link], row);
    expect(values.l).toBe("Confirmar presença");
    const out = await generatePdf(await sampleDesign(), [link], fonts, values);
    expect((await textItems(out)).map((t) => t.str)).toContain("Confirmar presença");
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    const annots = await (await doc.getPage(1)).getAnnotations();
    expect(annots.map((a) => a.url)).toEqual(["https://exemplo.co.mz/r/abc"]);
  });

  it("without a link (no guest yet) it is just text", async () => {
    const { valuesFor } = await import("./guests");
    const link = field({ id: "l", text: "Confirmar presença", link: true, fontId: "prata" });
    const out = await generatePdf(await sampleDesign(), [link], fonts, valuesFor([link], null));
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    expect(await (await doc.getPage(1)).getAnnotations()).toEqual([]);
  });
});

describe("Lista de presentes and Outro link", () => {
  const annotUrls = async (out: Uint8Array) => {
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    return (await (await doc.getPage(1)).getAnnotations()).map((a) => a.url);
  };

  it("the gift list opens each guest's own page of the list", async () => {
    const { valuesFor } = await import("./guests");
    const { LINK_COLUMN } = await import("./qr");
    const gifts = field({ id: "g", text: "Lista de presentes", link: "gifts", fontId: "prata", maxSize: 14 });
    const values = valuesFor([gifts], { Nome: "Ana", [LINK_COLUMN]: "https://exemplo.co.mz/r/abc" });
    expect(values.g).toBe("Lista de presentes");
    expect(await annotUrls(await generatePdf(await sampleDesign(), [gifts], fonts, values))).toEqual(["https://exemplo.co.mz/r/abc/presentes"]);
    // No guest link yet: just the text.
    expect(await annotUrls(await generatePdf(await sampleDesign(), [gifts], fonts, valuesFor([gifts], null)))).toEqual([]);
  });

  it("a custom link is the same on every invite, and is only a link once it is a web address", async () => {
    const { valuesFor } = await import("./guests");
    const own = field({ id: "o", text: "Ver as fotos", href: "noivos.co.mz/fotos", fontId: "prata", maxSize: 14 });
    expect(await annotUrls(await generatePdf(await sampleDesign(), [own], fonts, valuesFor([own], { Nome: "Ana" })))).toEqual(["https://noivos.co.mz/fotos"]);
    const unfinished = { ...own, href: "ainda não" };
    expect(await annotUrls(await generatePdf(await sampleDesign(), [unfinished], fonts, valuesFor([unfinished], null)))).toEqual([]);
  });

  it("custom links: web addresses only", async () => {
    const { customUrl } = await import("./guests");
    expect(customUrl("https://exemplo.co.mz/a?b=1")).toBe("https://exemplo.co.mz/a?b=1");
    expect(customUrl("www.youtube.com/watch?v=x")).toBe("https://www.youtube.com/watch?v=x");
    expect(customUrl("javascript:alert(1)")).toBe("");
    expect(customUrl("olá mundo")).toBe("");
    expect(customUrl("localhost")).toBe("");
    expect(customUrl("")).toBe("");
  });

  it("each element has its icon, and the icon can be changed", async () => {
    const { fieldIcon } = await import("./icons");
    expect(fieldIcon({ link: "gifts" })).toBe("gift");
    expect(fieldIcon({ link: true })).toBe("confirm");
    expect(fieldIcon({ href: "" })).toBe("link");
    expect(fieldIcon({ href: "", icon: "camera" })).toBe("camera");
  });
});

describe("Local element", () => {
  it("prints its text with the venue's map behind it, the same for every guest", async () => {
    const { valuesFor } = await import("./guests");
    const venue = field({ id: "m", label: "Local", text: "Ver no mapa", map: "Jardim Tunduru, Maputo", fontId: "prata", maxSize: 12 });
    const values = valuesFor([venue], { Nome: "Ana" });
    expect(values.m).toBe("Ver no mapa");
    const out = await generatePdf(await sampleDesign(), [venue], fonts, values);
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    const annots = await (await doc.getPage(1)).getAnnotations();
    expect(annots.map((a) => a.url)).toEqual(["https://www.google.com/maps/search/?api=1&query=Jardim%20Tunduru%2C%20Maputo"]);
  });
});

describe("element icons", () => {
  const font = () => fonts["prata"].font;
  const venue = (over: Partial<Field> = {}) =>
    field({ id: "m", label: "Local", text: "Ver no mapa", map: "Maputo", fontId: "prata", maxSize: 14, minSize: 6, x: 100, y: 200, w: 200, h: 30, ...over });

  it("Ícone e texto: the icon sits before the text, and the pair stays centred", async () => {
    const { layoutField } = await import("./layout");
    const plain = layoutField(font(), venue(), "Ver no mapa");
    const both = layoutField(font(), venue({ iconMode: "both" }), "Ver no mapa");
    expect(plain.icon).toBeUndefined();
    expect(both.icon).toBeDefined();
    const icon = both.icon!;
    const line = both.lines[0];
    expect(icon.size).toBeCloseTo(both.size, 5);
    expect(icon.x + icon.size).toBeLessThan(line.x); // a gap, then the text
    const left = icon.x - 100;
    const right = 300 - (line.x + line.width);
    expect(left).toBeCloseTo(right, 3); // centred as one
    expect(icon.y).toBeLessThan(line.baseline); // up beside the letters
    expect(icon.y + icon.size).toBeGreaterThan(line.baseline - both.size);
  });

  it("the icon's room counts when the text is shrunk to fit", async () => {
    const { layoutField } = await import("./layout");
    const narrow = { w: 90, maxSize: 30 };
    const plain = layoutField(font(), venue(narrow), "Ver no mapa");
    const both = layoutField(font(), venue({ ...narrow, iconMode: "both" }), "Ver no mapa");
    expect(both.size).toBeLessThan(plain.size);
    expect(both.icon!.x).toBeGreaterThanOrEqual(100 - 1e-6);
    expect(both.lines[0].x + both.lines[0].width).toBeLessThanOrEqual(190 + 1e-6);
  });

  it("Só ícone: just the icon, in the box; nothing when there is no value", async () => {
    const { layoutField } = await import("./layout");
    const only = layoutField(font(), venue({ iconMode: "icon" }), "Ver no mapa");
    expect(only.lines).toEqual([]);
    expect(only.icon!.size).toBeCloseTo(Math.min(14 * 1.4, 30), 5);
    expect(only.icon!.x).toBeCloseTo(100 + (200 - only.icon!.size) / 2, 5);
    const mesa = field({ id: "t", column: "Mesa", prefix: "Mesa ", icon: "table", iconMode: "both", fontId: "prata" });
    expect(layoutField(font(), mesa, "").icon).toBeUndefined();
    expect(layoutField(font(), mesa, "4").icon).toBeDefined();
  });

  it("the PDF draws the icon as a line drawing, and the icon opens the link too", async () => {
    const { valuesFor } = await import("./guests");
    const f = venue({ iconMode: "both" });
    const out = await generatePdf(await sampleDesign(), [f], fonts, valuesFor([f], null));
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    const page = await doc.getPage(1);
    const ops = await page.getOperatorList();
    expect(ops.fnArray).toContain(pdfjs.OPS.setLineCap);
    expect(ops.fnArray).toContain(pdfjs.OPS.setLineJoin);
    const annots = await page.getAnnotations();
    expect(annots).toHaveLength(2); // the icon and the text
    expect(new Set(annots.map((a) => a.url))).toEqual(new Set(["https://www.google.com/maps/search/?api=1&query=Maputo"]));
  });

  it("every icon path is understood by the PDF writer", async () => {
    const { ICON_PATHS } = await import("./icons");
    for (const icon of Object.keys(ICON_PATHS) as (keyof typeof ICON_PATHS)[]) {
      const f = field({ id: icon, text: "x", icon, iconMode: "icon", fontId: "prata" });
      await expect(generatePdf(await sampleDesign(), [f], fonts)).resolves.toBeInstanceOf(Uint8Array);
    }
  });
});

describe("icon position", () => {
  const font = () => fonts["prata"].font;
  const venue = (over: Partial<Field> = {}) =>
    field({ id: "m", text: "Ver no mapa", map: "Maputo", fontId: "prata", maxSize: 14, minSize: 6, x: 100, y: 200, w: 200, h: 60, iconMode: "both", ...over });

  it("after the text: the icon follows the last line, still centred as a pair", async () => {
    const { layoutField } = await import("./layout");
    const L = layoutField(font(), venue({ iconPos: "right" }), "Ver no mapa");
    const line = L.lines[0];
    expect(L.icon!.x).toBeGreaterThan(line.x + line.width);
    expect(line.x - 100).toBeCloseTo(300 - (L.icon!.x + L.icon!.size), 3);
  });

  it("above or below: the icon sits over / under the text, centred, inside the box", async () => {
    const { layoutField } = await import("./layout");
    for (const pos of ["top", "bottom"] as const) {
      const L = layoutField(font(), venue({ iconPos: pos }), "Ver no mapa");
      const line = L.lines[0];
      const icon = L.icon!;
      expect(icon.x + icon.size / 2).toBeCloseTo(line.x + line.width / 2, 3);
      if (pos === "top") expect(icon.y + icon.size).toBeLessThan(line.baseline - L.size * 0.6);
      else expect(icon.y).toBeGreaterThan(line.baseline);
      expect(icon.y).toBeGreaterThanOrEqual(200 - 1e-6);
      expect(icon.y + icon.size).toBeLessThanOrEqual(260 + 1e-6);
    }
  });

  it("a short box: the icon above takes room, so the letters get smaller", async () => {
    const { layoutField } = await import("./layout");
    const short = { h: 24, maxSize: 30 };
    const beside = layoutField(font(), venue({ ...short, iconPos: "left", w: 400 }), "Ver no mapa");
    const above = layoutField(font(), venue({ ...short, iconPos: "top", w: 400 }), "Ver no mapa");
    expect(above.size).toBeLessThan(beside.size);
    expect(above.icon!.y).toBeGreaterThanOrEqual(200 - 1e-6);
  });
});

describe("WhatsApp element", () => {
  it("each guest's invite opens WhatsApp with their own message", async () => {
    const { valuesFor } = await import("./guests");
    const wa = field({ id: "w", label: "WhatsApp", text: "Confirmar presença", whatsapp: { phone: "84 123 4567", message: "Olá! Confirmo a presença de {Nome}." }, fontId: "prata", maxSize: 12 });
    const design = await sampleDesign();
    const urls: string[] = [];
    for (const Nome of ["Ana Machava", "Rui Tembe"]) {
      const values = valuesFor([wa], { Nome });
      expect(values.w).toBe("Confirmar presença");
      const out = await generatePdf(design, [wa], fonts, values);
      const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
      urls.push(...(await (await doc.getPage(1)).getAnnotations()).map((a) => a.url as string));
    }
    expect(urls).toEqual([
      "https://wa.me/258841234567?text=Ol%C3%A1!%20Confirmo%20a%20presen%C3%A7a%20de%20Ana%20Machava.",
      "https://wa.me/258841234567?text=Ol%C3%A1!%20Confirmo%20a%20presen%C3%A7a%20de%20Rui%20Tembe.",
    ]);
  });

  it("without a number it is just text", async () => {
    const { valuesFor } = await import("./guests");
    const wa = field({ id: "w", text: "Confirmar", whatsapp: { phone: "", message: "Olá" }, fontId: "prata" });
    const out = await generatePdf(await sampleDesign(), [wa], fonts, valuesFor([wa], { Nome: "Ana" }));
    const doc = await pdfjs.getDocument({ data: out.slice() }).promise;
    expect(await (await doc.getPage(1)).getAnnotations()).toEqual([]);
  });
});
