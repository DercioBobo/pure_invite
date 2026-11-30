import { describe, expect, it } from "vitest";
import { canTake, emptyDraft, giftKind, giftRow, giftStatus, isFull, pickError, shopUrl, type GuestGift } from "./gifts";

const gift = (over: Partial<GuestGift> = {}): GuestGift => ({ id: "g", name: "Pratos", note: null, url: null, quantity: 1, taken: 0, mine: 0, ...over });

describe("gift list rules", () => {
  it("a gift is wanted once, several times, or without limit", () => {
    expect(giftKind(gift())).toBe("one");
    expect(giftKind(gift({ quantity: 12 }))).toBe("many");
    expect(giftKind(gift({ quantity: null }))).toBe("open");
  });

  it("how many a guest can still take counts their own", () => {
    expect(canTake(gift({ quantity: 12, taken: 8, mine: 0 }))).toBe(4);
    expect(canTake(gift({ quantity: 12, taken: 12, mine: 5 }))).toBe(5); // all theirs to change
    expect(canTake(gift({ quantity: 1, taken: 1, mine: 0 }))).toBe(0);
    expect(canTake(gift({ quantity: null, taken: 40 }))).toBe(1);
  });

  it("full only when a limit is reached", () => {
    expect(isFull(gift({ taken: 1 }))).toBe(true);
    expect(isFull(gift({ quantity: 12, taken: 11 }))).toBe(false);
    expect(isFull(gift({ quantity: null, taken: 99 }))).toBe(false);
  });

  it("says what is left in words", () => {
    expect(giftStatus(gift())).toBe("Disponível");
    expect(giftStatus(gift({ taken: 1 }))).toBe("Já escolhido");
    expect(giftStatus(gift({ taken: 1, mine: 1 }))).toBe("Escolhido por si");
    expect(giftStatus(gift({ quantity: 12 }))).toBe("Pedem-se 12");
    expect(giftStatus(gift({ quantity: 12, taken: 8 }))).toBe("Faltam 4 de 12");
    expect(giftStatus(gift({ quantity: 12, taken: 12 }))).toBe("Completo: 12 de 12");
    expect(giftStatus(gift({ quantity: null, taken: 3 }))).toBe("3 pessoas oferecem");
  });

  it("explains a gift taken in the meantime", () => {
    expect(pickError({ ok: false, error: "full", left: 2 })).toContain("faltam 2");
    expect(pickError({ ok: false, error: "full", left: 0 })).toBe("Entretanto outra pessoa escolheu este presente.");
  });
});

describe("the host's gift form", () => {
  it("saves a gift once, several, or without limit", () => {
    expect(giftRow({ ...emptyDraft(), name: " Micro-ondas " })).toEqual({ name: "Micro-ondas", note: null, url: null, quantity: 1 });
    expect(giftRow({ ...emptyDraft(), name: "Pratos", kind: "many", count: 12 })).toMatchObject({ quantity: 12 });
    expect(giftRow({ ...emptyDraft(), name: "Lua de mel", kind: "open" })).toMatchObject({ quantity: null });
  });

  it("refuses what the database would", () => {
    expect(giftRow(emptyDraft())).toBe("Escreva o nome do presente.");
    expect(giftRow({ ...emptyDraft(), name: "Pratos", kind: "many", count: 1 })).toMatch(/de 2 a 999/);
    expect(giftRow({ ...emptyDraft(), name: "X", url: "não é link" })).toMatch(/endereço/);
  });

  it("completes shop links", () => {
    expect(shopUrl("loja.co.mz/panelas")).toBe("https://loja.co.mz/panelas");
    expect(shopUrl("http://loja.co.mz")).toBe("http://loja.co.mz");
    expect(shopUrl("panelas")).toBe("");
  });
});
