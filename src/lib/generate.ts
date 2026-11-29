import { LineCapStyle, LineJoinStyle, PDFDocument, PDFFont, PDFImage, PDFPage, PDFString, popGraphicsState, pushGraphicsState, rgb, setCharacterSpacing, setLineJoin } from "pdf-lib";
import JSZip from "jszip";
import { fontkit } from "./fontkit";
import { fieldsFor, fileNames, linkKey, ownText, valuesFor } from "./guests";
import { fieldIcon, ICON_FILLED, ICON_GRID, ICON_PATHS, ICON_STROKE } from "./icons";
import { layoutField, toPdfY } from "./layout";
import { containIn } from "./image";
import { LINK_COLUMN, layoutQr } from "./qr";
import type { Design, Field, FontSet } from "./types";

type PdfLibFontkit = Parameters<PDFDocument["registerFontkit"]>[0];

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Makes a rectangle of the page (PDF coordinates) open a web link when tapped. */
function addLink(doc: PDFDocument, page: PDFPage, rect: [number, number, number, number], url: string) {
  if (!/^https?:\/\//.test(url)) return;
  const annot = doc.context.register(
    doc.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: rect,
      Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
    }),
  );
  page.node.addAnnot(annot);
}

async function newDoc() {
  const doc = await PDFDocument.create();
  // pdf-lib's Fontkit type is structurally the same object as our wrapper.
  doc.registerFontkit(fontkit as unknown as PdfLibFontkit);
  return doc;
}

/** Fonts and images already embedded in one output document. */
interface DocCache {
  fonts: Map<string, PDFFont>;
  image?: PDFImage;
  /** Pictures placed as fields, embedded once per document (by field id). */
  pictures?: Map<string, PDFImage>;
}

/**
 * Writes invites from one design. The source PDF is parsed once; every invite
 * copies its page and draws the fields on top (the original stays vector).
 * Pure pdf-lib, no DOM: runs in the browser, a Web Worker and tests.
 */
export class InviteWriter {
  private constructor(
    private design: Design,
    private fonts: FontSet,
    private src: PDFDocument | null,
  ) {}

  static async create(design: Design, fonts: FontSet) {
    const src = design.kind === "pdf" ? await PDFDocument.load(design.bytes, { ignoreEncryption: true }) : null;
    return new InviteWriter(design, fonts, src);
  }

  /** Adds one invite page to `out`. `values` maps field id → text. */
  async addPage(out: PDFDocument, cache: DocCache, fields: Field[], values: Record<string, string>) {
    const { design } = this;
    let originX = 0;
    let originY = 0;
    let pageHeight = design.heightPt;

    let page;
    if (this.src) {
      const [copied] = await out.copyPages(this.src, [design.pageIndex]);
      page = out.addPage(copied);
      // The visible area is the CropBox; its origin is not always (0, 0).
      const crop = page.getCropBox();
      originX = crop.x;
      originY = crop.y;
      pageHeight = crop.height;
    } else {
      page = out.addPage([design.widthPt, design.heightPt]);
      cache.image ??= design.kind === "png" ? await out.embedPng(design.bytes) : await out.embedJpg(design.bytes);
      page.drawImage(cache.image, { x: 0, y: 0, width: design.widthPt, height: design.heightPt });
    }

    for (const field of fields) {
      if (field.kind === "image") {
        if (!field.image) continue;
        cache.pictures ??= new Map();
        let pic = cache.pictures.get(field.id);
        if (!pic) {
          pic = field.image.startsWith("data:image/png") ? await out.embedPng(field.image) : await out.embedJpg(field.image);
          cache.pictures.set(field.id, pic);
        }
        const c = containIn(field, pic.width / pic.height);
        page.drawImage(pic, { x: originX + c.x, y: originY + toPdfY(pageHeight, c.y) - c.h, width: c.w, height: c.h });
        continue;
      }
      if (field.kind === "qr") {
        const url = values[field.id];
        if (!url) continue; // no link for this guest (e.g. not saved to the account)
        const q = layoutQr(url, field);
        const top = originY + toPdfY(pageHeight, q.y);
        if (field.qrBackground) {
          page.drawRectangle({ x: originX + q.x, y: top - q.size, width: q.size, height: q.size, color: rgb(1, 1, 1) });
        }
        page.drawSvgPath(q.path, { x: originX + q.x, y: top, scale: q.module, color: hexToRgb(field.color) });
        addLink(out, page, [originX + q.x, top - q.size, originX + q.x + q.size, top], url);
        continue;
      }

      const loaded = this.fonts[field.fontId];
      if (!loaded) throw new Error(`Font not loaded: ${field.fontId}`);

      const L = layoutField(loaded.font, field, values[field.id] ?? "");
      if (L.lines.length === 0 && !L.icon) continue; // empty fields are hidden
      const url = ownText(field) ? values[linkKey(field.id)] : field.column === LINK_COLUMN ? values[field.id] : "";

      const icon = fieldIcon(field);
      if (L.icon && icon) {
        const top = originY + toPdfY(pageHeight, L.icon.y);
        const at = { x: originX + L.icon.x, y: top, scale: L.icon.size / ICON_GRID };
        if (ICON_FILLED.has(icon)) {
          page.drawSvgPath(ICON_PATHS[icon], { ...at, color: hexToRgb(field.color) });
        } else {
          page.pushOperators(pushGraphicsState(), setLineJoin(LineJoinStyle.Round));
          page.drawSvgPath(ICON_PATHS[icon], { ...at, borderColor: hexToRgb(field.color), borderWidth: ICON_STROKE, borderLineCap: LineCapStyle.Round });
          page.pushOperators(popGraphicsState());
        }
        if (url) addLink(out, page, [originX + L.icon.x, top - L.icon.size, originX + L.icon.x + L.icon.size, top], url);
      }
      if (L.lines.length === 0) continue;

      let pdfFont = cache.fonts.get(field.fontId);
      if (!pdfFont) {
        pdfFont = await out.embedFont(loaded.bytes, { subset: true });
        cache.fonts.set(field.fontId, pdfFont);
      }

      if (L.spacing) page.pushOperators(setCharacterSpacing(L.spacing));
      for (const line of L.lines) {
        const baseY = originY + toPdfY(pageHeight, line.baseline);
        page.drawText(line.text, { x: originX + line.x, y: baseY, size: L.size, font: pdfFont, color: hexToRgb(field.color) });
        if (url) {
          const { ascent, descent } = loaded.font;
          addLink(out, page, [originX + line.x, baseY + descent * L.scale, originX + line.x + line.width, baseY + ascent * L.scale], url);
        }
      }
      if (L.spacing) page.pushOperators(setCharacterSpacing(0));
    }
  }

  async single(fields: Field[], values: Record<string, string>): Promise<Uint8Array> {
    const out = await newDoc();
    await this.addPage(out, { fonts: new Map() }, fields, values);
    return out.save();
  }
}

/** One invite using each field's fixed/preview text, or the given values. */
export async function generatePdf(
  design: Design,
  fields: Field[],
  fonts: FontSet,
  values: Record<string, string> = valuesFor(fields, null),
): Promise<Uint8Array> {
  const writer = await InviteWriter.create(design, fonts);
  return writer.single(fields, values);
}

export interface BatchOptions {
  format: "zip" | "combined";
  /** File-name pattern for ZIP entries, e.g. "{Nome}". */
  pattern: string;
}

export interface BatchResult {
  bytes: Uint8Array;
  fileName: string;
  mime: string;
}

/** One invite per guest: a ZIP of PDFs, or one PDF with a page per guest. */
export async function generateBatch(
  design: Design,
  fields: Field[],
  fonts: FontSet,
  rows: Record<string, string>[],
  options: BatchOptions,
  onProgress?: (done: number, total: number) => void,
): Promise<BatchResult> {
  if (rows.length === 0) throw new Error("A lista de convidados está vazia.");
  const writer = await InviteWriter.create(design, fonts);
  const base = design.name.replace(/\.[^.]+$/, "") || "convites";

  if (options.format === "combined") {
    const out = await newDoc();
    const cache: DocCache = { fonts: new Map() };
    for (let i = 0; i < rows.length; i++) {
      const fs = fieldsFor(fields, rows[i]);
      await writer.addPage(out, cache, fs, valuesFor(fs, rows[i]));
      onProgress?.(i + 1, rows.length);
    }
    return { bytes: await out.save(), fileName: `${base} - todos.pdf`, mime: "application/pdf" };
  }

  const zip = new JSZip();
  const names = fileNames(options.pattern, rows);
  for (let i = 0; i < rows.length; i++) {
    const fs = fieldsFor(fields, rows[i]);
    zip.file(names[i], await writer.single(fs, valuesFor(fs, rows[i])));
    onProgress?.(i + 1, rows.length);
  }
  // PDFs are already compressed; storing them is much faster and barely larger.
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "STORE" });
  return { bytes, fileName: `${base}.zip`, mime: "application/zip" };
}

/** A simple A5 sample invitation so the editor can be tried without a design of their own. */
export async function makeSamplePdf(fonts: FontSet): Promise<Uint8Array> {
  const doc = await newDoc();
  const W = 419.53;
  const H = 595.28;
  const page = doc.addPage([W, H]);
  const serif = await doc.embedFont(fonts["prata"].bytes, { subset: true });
  const script = await doc.embedFont(fonts["great-vibes"].bytes, { subset: true });
  const ink = rgb(0.36, 0.27, 0.2);
  const gold = rgb(0.72, 0.6, 0.38);

  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.99, 0.97, 0.93) });
  page.drawRectangle({ x: 20, y: 20, width: W - 40, height: H - 40, borderColor: gold, borderWidth: 1.5 });
  page.drawRectangle({ x: 26, y: 26, width: W - 52, height: H - 52, borderColor: gold, borderWidth: 0.5 });

  const centre = (text: string, font: PDFFont, size: number, y: number, color = ink) =>
    page.drawText(text, { x: (W - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color });

  centre("Convite", script, 56, H - 130, gold);
  centre("TEMOS O PRAZER DE CONVIDAR", serif, 11, H - 185);
  // Dotted guide where the guest name goes.
  for (let x = 90; x < W - 90; x += 6) {
    page.drawLine({ start: { x, y: H - 255 }, end: { x: x + 2, y: H - 255 }, thickness: 0.6, color: gold });
  }
  centre("para celebrar connosco o nosso casamento", serif, 11, H - 300);
  centre("Ana & João", script, 40, H - 360, gold);
  centre("Sábado, 13 de Março de 2027 · 16h00", serif, 11, H - 410);
  centre("Jardim Tunduru, Maputo", serif, 11, H - 428);
  centre("Mesa", serif, 10, 110);
  return doc.save();
}
