import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { FONTS } from "./fonts";
import { fontkit } from "./fontkit";
import { generateBatch, makeSamplePdf } from "./generate";
import {
  buildGuests,
  decodeText,
  fieldValue,
  fileNames,
  guessHasHeader,
  parseFile,
  parseText,
  suggestColumn,
} from "./guests";
import { withFieldDefaults, type Design, type Field, type FontSet } from "./types";

describe("parsing", () => {
  it("reads tab-separated text pasted from Excel", () => {
    const raw = parseText("Nome\tMesa\nAna Machava\t4\nJoão Silva\t7\n");
    expect(raw).toEqual([
      ["Nome", "Mesa"],
      ["Ana Machava", "4"],
      ["João Silva", "7"],
    ]);
  });

  it("detects ; as separator and handles quotes", () => {
    const raw = parseText('Nome;Mensagem\r\n"Silva; Ana";"Diz ""olá"""\r\n');
    expect(raw[1]).toEqual(["Silva; Ana", 'Diz "olá"']);
  });

  it("decodes Windows-1252 CSV from Portuguese Excel", () => {
    const bytes = new Uint8Array([0x4a, 0x6f, 0xe3, 0x6f, 0x3b, 0x43, 0xe7]); // "João;Cç" minus J-case
    expect(decodeText(bytes)).toBe("João;Cç");
  });

  it("reads the first sheet of an .xlsx file", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Nome do convidado", "Nº Mesa"],
        ["Conceição Mondlane", 12],
      ]),
      "Convidados",
    );
    const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
    expect(parseFile(bytes)).toEqual([
      ["Nome do convidado", "Nº Mesa"],
      ["Conceição Mondlane", "12"],
    ]);
  });
});

describe("building the guest list", () => {
  it("guesses headers", () => {
    expect(guessHasHeader([["Nome", "Mesa"], ["Ana", "4"]])).toBe(true);
    expect(guessHasHeader([["Ana Machava"], ["João Silva"]])).toBe(false);
  });

  it("names a single headerless column 'Nome' and drops empty rows and columns", () => {
    const g = buildGuests([["Ana", ""], [""], ["João", ""]], false);
    expect(g.columns).toEqual(["Nome"]);
    expect(g.rows).toEqual([{ Nome: "Ana" }, { Nome: "João" }]);
  });

  it("makes duplicate column names unique", () => {
    expect(buildGuests([["Nome", "Nome"], ["a", "b"]], true).columns).toEqual(["Nome", "Nome (2)"]);
  });
});

describe("mapping", () => {
  const cols = ["Nome do convidado", "Nº Mesa", "Telemóvel"];
  it("matches Portuguese headers to field names", () => {
    expect(suggestColumn("Nome", ["Nome", "Mesa"])).toBe("Nome");
    expect(suggestColumn("Nome", cols)).toBe("Nome do convidado");
    expect(suggestColumn("Mesa", cols)).toBe("Nº Mesa");
    expect(suggestColumn("Telefone", cols)).toBe("Telemóvel");
    expect(suggestColumn("Dress code", cols)).toBeNull();
  });

  it("uses the guest's cell when mapped, the fixed text otherwise", () => {
    const f = { text: "Fixo", column: "Nome" } as Field;
    expect(fieldValue(f, { Nome: "Ana" })).toBe("Ana");
    expect(fieldValue({ ...f, column: null }, { Nome: "Ana" })).toBe("Fixo");
    expect(fieldValue(f, null)).toBe("Fixo");
  });
});

describe("file names", () => {
  it("fills the pattern, strips illegal characters and keeps names unique", () => {
    const rows = [{ Nome: "Ana / Machava", Mesa: "4" }, { Nome: "Ana / Machava", Mesa: "4" }, { Nome: "", Mesa: "" }];
    expect(fileNames("{Nome} - Mesa {Mesa}", rows)).toEqual([
      "Ana Machava - Mesa 4.pdf",
      "Ana Machava - Mesa 4 (2).pdf",
      "Mesa.pdf",
    ]);
    expect(fileNames("{Nome}", rows)[2]).toBe("convite-3.pdf");
    expect(fileNames("{n} {Nome}", rows)[0]).toBe("1 Ana Machava.pdf");
  });
});

describe("generateBatch", () => {
  const fonts: FontSet = {};
  for (const f of FONTS) {
    const bytes = new Uint8Array(readFileSync(`public/fonts/${f.file}`));
    fonts[f.id] = { id: f.id, bytes, font: fontkit.create(bytes) };
  }
  const fields: Field[] = [
    withFieldDefaults({
      id: "f1", label: "Nome", text: "Nome", column: "Nome", x: 60, y: 300, w: 300, h: 44,
      fontId: "great-vibes", maxSize: 30, minSize: 10, color: "#3b2f2f", align: "center",
    }),
    withFieldDefaults({
      id: "f2", label: "Mesa", text: "", column: "Mesa", x: 160, y: 470, w: 100, h: 24,
      fontId: "prata", maxSize: 14, minSize: 8, color: "#3b2f2f", align: "center", prefix: "Mesa ",
    }),
  ];
  const rows = Array.from({ length: 30 }, (_, i) => ({ Nome: `Convidado Número ${i + 1}`, Mesa: String((i % 8) + 1) }));

  async function sample(): Promise<Design> {
    return { kind: "pdf", name: "casamento.pdf", bytes: await makeSamplePdf(fonts), pageIndex: 0, widthPt: 419.53, heightPt: 595.28 };
  }

  it("makes a ZIP with one PDF per guest", async () => {
    const progress: number[] = [];
    const res = await generateBatch(await sample(), fields, fonts, rows, { format: "zip", pattern: "{Nome}" }, (d) =>
      progress.push(d),
    );
    expect(res.fileName).toBe("casamento.zip");
    const zip = await JSZip.loadAsync(res.bytes);
    const names = Object.keys(zip.files);
    expect(names).toHaveLength(30);
    expect(names).toContain("Convidado Número 7.pdf");
    const pdf = await PDFDocument.load(await zip.files["Convidado Número 7.pdf"].async("uint8array"));
    expect(pdf.getPageCount()).toBe(1);
    expect(progress.at(-1)).toBe(30);
  });

  it("makes one combined PDF with a page per guest", async () => {
    const res = await generateBatch(await sample(), fields, fonts, rows, { format: "combined", pattern: "" });
    expect((await PDFDocument.load(res.bytes)).getPageCount()).toBe(30);
  });

  it("300 invites generate well under the 60-second goal", async () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ Nome: `Maria da Conceição ${i}`, Mesa: "3" }));
    const t = performance.now();
    const res = await generateBatch(await sample(), fields, fonts, many, { format: "zip", pattern: "{Nome}" });
    const seconds = (performance.now() - t) / 1000;
    console.log(`300 invites: ${seconds.toFixed(1)} s, ZIP ${(res.bytes.length / 1024 / 1024).toFixed(1)} MB`);
    expect(seconds).toBeLessThan(60);
  }, 120_000);
});
