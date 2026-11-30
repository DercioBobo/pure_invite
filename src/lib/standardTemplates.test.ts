import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { FONTS } from "./fonts";
import { fontkit } from "./fontkit";
import { generatePdf } from "./generate";
import { CATEGORY_LABEL, STANDARD_TEMPLATES, templateFields } from "./standardTemplates";
import { withFieldDefaults, type FontSet } from "./types";

const fonts: FontSet = {};
for (const f of FONTS) {
  const bytes = new Uint8Array(readFileSync(`public/fonts/${f.file}`));
  fonts[f.id] = { id: f.id, bytes, font: fontkit.create(bytes) };
}

describe("standard templates", () => {
  it("have unique ids and names, and a known type of event", () => {
    expect(new Set(STANDARD_TEMPLATES.map((t) => t.id)).size).toBe(STANDARD_TEMPLATES.length);
    expect(new Set(STANDARD_TEMPLATES.map((t) => t.name)).size).toBe(STANDARD_TEMPLATES.length);
    for (const t of STANDARD_TEMPLATES) expect(CATEGORY_LABEL[t.category]).toBeTruthy();
    expect(STANDARD_TEMPLATES.length).toBeGreaterThanOrEqual(6);
  });

  it.each(STANDARD_TEMPLATES.map((t) => [t.name, t] as const))("%s: an A5 background and texts that are all editable", async (_, t) => {
    const doc = await PDFDocument.load(await t.background());
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect([Math.round(Math.min(width, height)), Math.round(Math.max(width, height))]).toEqual([420, 595]);

    const fields = templateFields(t);
    expect(fields.length).toBe(t.texts.length);
    for (const f of fields) {
      expect(FONTS.some((x) => x.id === f.fontId)).toBe(true);
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x + f.w).toBeLessThanOrEqual(width + 0.5);
      expect(f.y).toBeGreaterThanOrEqual(0);
      expect(f.y + f.h).toBeLessThanOrEqual(height);
      expect(f.fromTemplate).toBe(true);
    }
    // Exactly one element is where the name goes, it comes first (the guest list links to it), and
    // every other text stays fixed text.
    expect(fields[0].label).toBe("Nome");
    expect(fields[0].fixed).toBeUndefined();
    expect(fields.slice(1).every((f) => f.fixed)).toBe(true);

    // With the texts drawn on, it still makes a valid one-page PDF.
    const design = { kind: "pdf" as const, name: t.name, bytes: await t.background(), pageIndex: 0, widthPt: width, heightPt: height };
    const out = await generatePdf(design, fields.map((f, i) => withFieldDefaults({ ...f, id: `t${i}` })), fonts);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
});

describe("templates filled from the event", () => {
  const byId = (id: string) => STANDARD_TEMPLATES.find((t) => t.id === id)!;
  const textOf = (fields: { label: string; text: string }[], label: string) => fields.find((f) => f.label === label)?.text;
  const event = { startsAt: "2030-03-13T14:00:00.000Z", venueName: "Quinta Nova", address: "Matola" };

  it("writes the date (in Maputo) and the place in each template's style", () => {
    const classico = templateFields(byId("classico"), event);
    expect(textOf(classico, "Quando")).toBe("Quarta-feira, 13 de Março de 2030 · 16h00");
    expect(textOf(classico, "Onde")).toBe("Quinta Nova, Matola");

    const moderno = templateFields(byId("moderno"), event);
    expect([textOf(moderno, "Data"), textOf(moderno, "Horas"), textOf(moderno, "Cidade")]).toEqual(["13.03.2030", "16h00", "Quinta Nova"]);

    expect(textOf(templateFields(byId("save-the-date"), event), "Data")).toBe("13 · 03 · 2030");
    expect(textOf(templateFields(byId("botanico"), event), "Onde")).toBe("16h00 · Quinta Nova, Matola");
    expect(textOf(templateFields(byId("gala"), event), "Quando")).toBe("Quarta-feira · 13 Março · 16h00");
  });

  it("keeps the sample text for what the event does not say", () => {
    const onlyPlace = templateFields(byId("batizado"), { venueName: "Igreja da Polana" });
    expect(textOf(onlyPlace, "Onde")).toBe("Igreja da Polana");
    expect(textOf(onlyPlace, "Quando")).toBe("Domingo · 6 de Junho · 10h00");
    expect(textOf(templateFields(byId("botanico"), { startsAt: event.startsAt }), "Onde")).toBe("16h00 · Quinta das Acácias, Matola");
    // Without an event, the samples as designed.
    expect(templateFields(byId("classico")).map((f) => f.text)).toEqual(templateFields(byId("classico"), null).map((f) => f.text));
  });

  it("every template uses the date or the place somewhere", () => {
    for (const t of STANDARD_TEMPLATES) expect(t.texts.some((x) => x.fill), t.name).toBe(true);
  });
});
