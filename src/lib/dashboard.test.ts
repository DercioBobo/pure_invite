import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { computeStats, exportRows, guestPhone, matches, safeCell, whatsappLink, type DashboardData, type GuestRow } from "./dashboard";
import { buildGuests, guessHasHeader, parseFile, suggestColumn } from "./guests";
import { guestTemplateWorkbook, TEMPLATE_COLUMNS } from "./template";

const guest = (over: Partial<GuestRow>): GuestRow => ({
  id: Math.random().toString(36),
  name: "Convidado",
  data: {},
  sortOrder: 0,
  openedAt: null,
  hasInvite: true,
  response: null,
  companions: 0,
  dietary: null,
  message: null,
  respondedAt: null,
  source: null,
  ...over,
});

const guests: GuestRow[] = [
  guest({ name: "Ana Machava", response: "yes", companions: 2, openedAt: "2026-11-28T10:00:00Z", data: { Mesa: "4" } }),
  guest({ name: "João Silva", response: "no", openedAt: "2026-11-28T10:00:00Z" }),
  guest({ name: "Marta Conceição", response: "maybe" }),
  guest({ name: "Carlos Mondlane", openedAt: "2026-11-28T11:00:00Z" }),
  guest({ name: "Rosa Tembe" }),
];

describe("dashboard counts", () => {
  it("counts answers, opens and people coming (guests who said yes plus companions)", () => {
    expect(computeStats(guests)).toEqual({ invited: 5, opened: 3, yes: 1, maybe: 1, no: 1, none: 2, people: 3 });
  });

  it("filters by answer, by not opened, and searches without accents", () => {
    expect(guests.filter((g) => matches(g, "none", "")).map((g) => g.name)).toEqual(["Carlos Mondlane", "Rosa Tembe"]);
    expect(guests.filter((g) => matches(g, "unopened", "")).map((g) => g.name)).toEqual(["Rosa Tembe"]);
    expect(guests.filter((g) => matches(g, "all", "conceicao")).map((g) => g.name)).toEqual(["Marta Conceição"]);
    expect(guests.filter((g) => matches(g, "all", "4")).map((g) => g.name)).toEqual(["Ana Machava"]);
  });
});

describe("Excel export", () => {
  const data: DashboardData = {
    event: { id: "e", name: "Casamento", starts_at: null, rsvp_deadline: null, guest_columns: ["Nome", "Mesa"] },
    guests: [guest({ name: "Ana", response: "yes", companions: 1, message: "=HYPERLINK(\"x\")", data: { Nome: "Ana", Mesa: "4" } })],
  };

  it("has the answer, the people count and the guest's own columns", () => {
    const [row] = exportRows(data);
    expect(row).toMatchObject({ Convidado: "Ana", Nome: "Ana", Mesa: "4", Resposta: "Vem", Acompanhantes: 1, "Total de pessoas": 2 });
  });

  it("keeps formula-looking text as plain text", () => {
    expect(exportRows(data)[0].Mensagem).toBe("'=HYPERLINK(\"x\")");
    expect(safeCell("+258 84")).toBe("'+258 84");
    expect(safeCell("Olá")).toBe("Olá");
  });
});

describe("WhatsApp", () => {
  it("finds the phone column and adds +258 to local Mozambican numbers", () => {
    expect(guestPhone({ Nome: "Ana", Telemóvel: "84 123 4567" })).toBe("84 123 4567");
    expect(guestPhone({ Nome: "Ana" })).toBeNull();
    expect(whatsappLink("84 123 4567", "Olá")).toBe("https://wa.me/258841234567?text=Ol%C3%A1");
    expect(whatsappLink("+258 82 765 4321", "x")).toBe("https://wa.me/258827654321?text=x");
    expect(whatsappLink("00351 912 345 678", "x")).toBe("https://wa.me/351912345678?text=x");
    expect(whatsappLink(null, "x")).toBe("https://wa.me/?text=x");
  });
});

describe("Excel template", () => {
  it("has a guest sheet with examples and a help sheet", () => {
    const wb = XLSX.read(guestTemplateWorkbook(), { type: "array" });
    expect(wb.SheetNames).toEqual(["Convidados", "Como preencher"]);
  });

  it("imports back with no manual mapping", () => {
    const raw = parseFile(guestTemplateWorkbook());
    expect(guessHasHeader(raw)).toBe(true);
    const list = buildGuests(raw, true);
    expect(list.columns).toEqual(TEMPLATE_COLUMNS);
    expect(list.rows).toHaveLength(3);
    expect(suggestColumn("Nome", list.columns)).toBe("Nome");
    expect(suggestColumn("Mesa", list.columns)).toBe("Mesa");
  });
});
