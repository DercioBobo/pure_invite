import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { applyImport, parseText, planImport, type GuestList } from "./guests";
import { groupByTable, seatingPdf, seatingWorkbook, tableCellValue, tableColumn, tableKey, tableLabel } from "./seating";

const list: GuestList = {
  columns: ["Nome", "Mesa", "Telefone"],
  rows: [
    { Nome: "Rosa Tembe", Mesa: "10", Telefone: "" },
    { Nome: "Ana Machava", Mesa: "4", Telefone: "84 123 4567" },
    { Nome: "Carlos Mondlane", Mesa: "Mesa 4", Telefone: "" },
    { Nome: "Família Sitoe", Mesa: "Mesa das Rosas", Telefone: "" },
    { Nome: "João Silva", Mesa: "", Telefone: "" },
    { Nome: "Bela Cossa", Mesa: "mesa nº 2", Telefone: "=1+1" },
  ],
  ids: ["a", "b", "c", "d", "e", "f"],
};

describe("tables", () => {
  it("finds the table column by meaning", () => {
    expect(tableColumn(["Nome", "Nº Mesa"])).toBe("Nº Mesa");
    expect(tableColumn(["Nome", "Table"])).toBe("Table");
    expect(tableColumn(["Nome", "A", "Telefone"])).toBeNull();
  });

  it("treats 4, Mesa 4 and mesa nº 4 as the same table", () => {
    expect(tableKey("4")).toBe(tableKey("Mesa 4"));
    expect(tableKey("mesa nº 4")).toBe(tableKey(" 4 "));
    expect(tableKey("Mesa das Rosas")).not.toBe(tableKey("4"));
    expect(tableLabel("4")).toBe("Mesa 4");
    expect(tableLabel("")).toBe("Sem mesa");
    expect(tableLabel("Mesa das Rosas")).toBe("Mesa das Rosas");
    expect(tableCellValue("Mesa 12")).toBe("12");
  });

  it("groups in a natural order: numbers, then names, then no table", () => {
    const groups = groupByTable(list, "Mesa");
    expect(groups.map((g) => g.label)).toEqual(["Mesa 2", "Mesa 4", "Mesa 10", "Mesa das Rosas", "Sem mesa"]);
    expect(groups[1].rows).toEqual([1, 2]);
    expect(groups[1].value).toBe("4");
  });

  it("adds the room plan's tables, even with nobody there yet", () => {
    const groups = groupByTable(list, "Mesa", ["Mesa 4", "7", "Noivos", "", undefined]);
    expect(groups.map((g) => g.label)).toEqual(["Mesa 2", "Mesa 4", "Mesa 7", "Mesa 10", "Mesa das Rosas", "Noivos", "Sem mesa"]);
    expect(groups.find((g) => g.label === "Mesa 4")!.rows).toEqual([1, 2]);
    const seven = groups.find((g) => g.label === "Mesa 7")!;
    expect(seven).toMatchObject({ value: "7", rows: [] });
  });

  it("a new imported list gets a Mesa column", () => {
    const plan = planImport(parseText("Ana\nJoão\n"), false, null, null);
    expect(applyImport(null, plan, { mode: "append", nameColumn: null, skipDuplicates: true }).list.columns).toEqual(["Nome", "Mesa"]);
    const withTable = planImport(parseText("Nome\tNº Mesa\nAna\t4\n"), true, null, null);
    expect(applyImport(null, withTable, { mode: "append", nameColumn: null, skipDuplicates: true }).list.columns).toEqual(["Nome", "Nº Mesa"]);
  });
});

describe("table plan exports", () => {
  it("Excel: ordered by table and name, with a summary sheet", () => {
    const wb = XLSX.read(seatingWorkbook(list, "Nome", "Mesa"), { type: "array" });
    expect(wb.SheetNames).toEqual(["Por mesa", "Resumo das mesas"]);
    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets["Por mesa"], { header: 1 });
    expect(rows[0]).toEqual(["Mesa", "Nome", "Telefone"]);
    expect(rows.slice(1).map((r) => r[1])).toEqual(["Bela Cossa", "Ana Machava", "Carlos Mondlane", "Rosa Tembe", "Família Sitoe", "João Silva"]);
    expect(rows[1][2]).toBe("'=1+1"); // not a formula
    const summary = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets["Resumo das mesas"], { header: 1 });
    expect(summary[2]).toEqual(["Mesa 4", 2, "Ana Machava, Carlos Mondlane"]);
  });

  const fonts = {
    heading: new Uint8Array(readFileSync(join(process.cwd(), "public/fonts/Prata-Regular.ttf"))),
    body: new Uint8Array(readFileSync(join(process.cwd(), "public/fonts/Lato-Regular.ttf"))),
  };

  it("PDF list: fits many tables on A4 pages", async () => {
    const big: GuestList = {
      columns: ["Nome", "Mesa"],
      rows: Array.from({ length: 240 }, (_, i) => ({ Nome: `Convidado ${i + 1}`, Mesa: String((i % 24) + 1) })),
      ids: Array.from({ length: 240 }, (_, i) => String(i)),
    };
    const doc = await PDFDocument.load(await seatingPdf(big, "Nome", "Mesa", { layout: "list", title: "Casamento Ana & João", fonts }));
    const pages = doc.getPages();
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.length).toBeLessThan(6);
    expect(Math.round(pages[0].getWidth())).toBe(595);
  });

  it("PDF cards: one A5 page per table, guests without a table left out", async () => {
    const doc = await PDFDocument.load(await seatingPdf(list, "Nome", "Mesa", { layout: "cards", title: "Casamento", fonts }));
    expect(doc.getPageCount()).toBe(4);
    expect(Math.round(doc.getPage(0).getWidth())).toBe(420);
  });
});

describe("people per invite", () => {
  it("reads the Pessoas column and counts people per table", async () => {
    const { parseSeats, seatsColumn } = await import("./guests");
    const { peopleIn } = await import("./seating");
    expect(seatsColumn(["Nome", "Mesa", "Nº de pessoas"])).toBe("Nº de pessoas");
    expect(seatsColumn(["Nome", "Lugares"])).toBe("Lugares");
    expect(seatsColumn(["Nome", "Mesa"])).toBeNull();
    expect(parseSeats("2")).toBe(2);
    expect(parseSeats("3 pessoas")).toBe(3);
    expect(parseSeats("")).toBeNull();
    expect(parseSeats("0")).toBeNull();
    expect(parseSeats("99")).toBeNull();

    const withPeople: GuestList = {
      columns: ["Nome", "Mesa", "Pessoas"],
      rows: [
        { Nome: "Ana", Mesa: "4", Pessoas: "2" },
        { Nome: "Família Sitoe", Mesa: "4", Pessoas: "5" },
        { Nome: "João", Mesa: "7", Pessoas: "" }, // no number counts as 1
      ],
      ids: ["a", "b", "c"],
    };
    expect(peopleIn(withPeople, [0, 1], "Nome")).toBe(7);
    expect(peopleIn(withPeople, [2], "Nome")).toBe(1);
    expect(peopleIn(list, [0, 1], "Nome")).toBeNull(); // no Pessoas column

    const wb = XLSX.read(seatingWorkbook(withPeople, "Nome", "Mesa"), { type: "array" });
    const summary = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets["Resumo das mesas"], { header: 1 });
    expect(summary[0]).toEqual(["Mesa", "Convites", "Pessoas", "Nomes"]);
    expect(summary[1]).toEqual(["Mesa 4", 2, 7, "Ana, Família Sitoe"]);
    expect(summary[summary.length - 1]).toEqual(["Total", 3, 8, ""]);
  });
});
