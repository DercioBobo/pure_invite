// The room plan on paper: one landscape (or portrait) page, drawn from the same shapes as the screen.
import { PDFDocument, rgb, type PDFFont, type PDFPageDrawSVGOptions } from "pdf-lib";
import { fontkit } from "./fontkit";
import { isTable, itemPrims, roomPrims, seatCount, tableGeometry, type FloorPlan, type PlanItem, type Prim, type TableFill } from "./floorplan";

type PdfLibFontkit = Parameters<PDFDocument["registerFontkit"]>[0];

const MM = 72 / 25.4;

const color = (hex: string) => {
  const v = parseInt(hex.slice(1), 16);
  return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
};

export interface PlanPdfOptions {
  title: string;
  paper: "a4" | "a3";
  /** People at each table, when the guest list says so. */
  fillOf: (item: PlanItem) => TableFill | null;
  fonts: { serif: Uint8Array; sans: Uint8Array; bold: Uint8Array };
  /** Pages added after the plan (the guests by table). */
  appendix?: Uint8Array;
}

export async function floorPlanPdf(plan: FloorPlan, opts: PlanPdfOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit as unknown as PdfLibFontkit);
  const fonts: Record<"serif" | "sans" | "bold", PDFFont> = {
    serif: await doc.embedFont(opts.fonts.serif, { subset: true }),
    sans: await doc.embedFont(opts.fonts.sans, { subset: true }),
    bold: await doc.embedFont(opts.fonts.bold, { subset: true }),
  };
  const title = opts.title.trim() || "Planta da sala";
  doc.setTitle(`${title} – Planta da sala`);
  doc.setLanguage("pt-MZ");

  const [a, b] = opts.paper === "a3" ? [420 * MM, 297 * MM] : [297 * MM, 210 * MM];
  const landscape = plan.width >= plan.height;
  const [W, H] = landscape ? [a, b] : [b, a];
  const page = doc.addPage([W, H]);
  const margin = 14 * MM;

  // Heading.
  page.drawText(title, { x: margin, y: H - margin - 16, size: 18, font: fonts.serif, color: color("#2b2126") });
  const tables = plan.items.filter((i) => isTable(i.kind));
  const sub = `Planta da sala – ${tables.length} ${tables.length === 1 ? "mesa" : "mesas"}, ${seatCount(plan)} lugares`;
  page.drawText(sub, { x: margin, y: H - margin - 32, size: 9.5, font: fonts.sans, color: color("#7c7075") });

  // The room, as large as fits below the heading.
  const top = H - margin - 48;
  const availW = W - margin * 2;
  const availH = top - margin;
  const pad = 12; // room for the wall's thickness
  const s = Math.min(availW / (plan.width + pad * 2), availH / (plan.height + pad * 2));
  const ox = margin + (availW - plan.width * s) / 2;
  const oy = top - (availH - plan.height * s) / 2; // y of the room's top edge

  const draw = (p: Prim) => {
    if (p.t === "path") {
      const o: PDFPageDrawSVGOptions = { x: ox, y: oy, scale: s };
      if (p.fill) o.color = color(p.fill);
      if (p.stroke) {
        o.borderColor = color(p.stroke);
        // Line width and dashes are in plan units: pdf-lib applies the scale to them.
        o.borderWidth = p.sw ?? 1;
        if (p.dash) o.borderDashArray = p.dash;
      }
      if (!p.fill && !p.stroke) return;
      page.drawSvgPath(p.d, o);
      return;
    }
    const font = fonts[p.font];
    const size = p.size * s;
    const w = font.widthOfTextAtSize(p.text, size);
    page.drawText(p.text, { x: ox + p.x * s - w / 2, y: oy - p.y * s - size * 0.35, size, font, color: color(p.color) });
  };

  roomPrims(plan).forEach(draw);
  // Zones under tables, so a table placed on the edge of the dance floor stays readable.
  const order = [...plan.items].sort((x, y) => Number(isTable(x.kind)) - Number(isTable(y.kind)));
  for (const item of order) itemPrims(item, isTable(item.kind) ? opts.fillOf(item) : null).forEach(draw);

  // Over-full tables, listed under the plan so nobody misses them.
  const over = tables.filter((t) => {
    const f = opts.fillOf(t);
    return f && f.people > tableGeometry(t).chairs.length;
  });
  if (over.length) {
    const msg = `Mais pessoas do que lugares: ${over.map((t) => `${t.table} (${opts.fillOf(t)!.people}/${tableGeometry(t).chairs.length})`).join(", ")}`;
    page.drawText(msg.length > 160 ? `${msg.slice(0, 157)}…` : msg, { x: margin, y: margin / 2, size: 8.5, font: fonts.sans, color: color("#9b1c1c") });
  }

  if (opts.appendix) {
    const extra = await PDFDocument.load(opts.appendix);
    const pages = await doc.copyPages(extra, extra.getPageIndices());
    pages.forEach((p) => doc.addPage(p));
  }
  return doc.save();
}
