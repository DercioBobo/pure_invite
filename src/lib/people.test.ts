import { describe, expect, it } from "vitest";
import { seatsColumn } from "./guests";
import { cleanSeats, inferSeats, seatsFor } from "./people";

describe("people per invite, from the name", () => {
  it.each([
    ["João", 1],
    ["João Maria", 1], // one person with two names
    ["Maria da Conceição Machava", 1],
    ["João e Maria", 2],
    ["João & Maria", 2],
    ["João, Maria e Ana", 3],
    ["João e Maria e Ana", 3],
    ["João, Maria, Ana e Rui", 4],
    ["Casal João", 2],
    ["Casal Machava", 2],
    ["Família Bobo", 2], // size unknown: 2 by default
    ["FAMÍLIA BOBO", 2],
    ["Família Bobo (5)", 5],
    ["Família Bobo - 4 pessoas", 4],
    ["Sr. e Sra. Bobo", 2],
    ["Exmos. Srs. Machava", 2],
    ["Os noivos", 2],
    ["João e esposa", 2],
    ["Ana e marido", 2],
    ["João + 1", 2],
    ["João +2", 3],
    ["João e filhos", 3],
    ["Casal Silva e filhos", 4],
    ["Ana e família", 3],
    ["Dr. João e Dra. Maria", 2],
    ["", 1],
  ])("%s → %i", (name, n) => {
    expect(inferSeats(name)).toBe(n);
  });

  it("a number written in the column wins over the name", () => {
    expect(seatsFor({ Nome: "Família Bobo", "Nr de convidados": "6" }, "Nr de convidados", "Nome")).toBe(6);
    expect(seatsFor({ Nome: "Família Bobo", "Nr de convidados": "" }, "Nr de convidados", "Nome")).toBe(2);
  });

  it("the column keeps only whole numbers from 1 to 21", () => {
    expect(cleanSeats("2")).toBe("2");
    expect(cleanSeats("3 pessoas")).toBe("3");
    expect(cleanSeats("dois")).toBe("");
    expect(cleanSeats("0")).toBe("");
    expect(cleanSeats("50")).toBe("");
  });

  it("finds the column by its usual names", () => {
    expect(seatsColumn(["Nome", "Nr de convidados"])).toBe("Nr de convidados");
    expect(seatsColumn(["Nome", "Nº de convidados"])).toBe("Nº de convidados");
    expect(seatsColumn(["Nome", "Número de convidados"])).toBe("Número de convidados");
    expect(seatsColumn(["Nome", "Pessoas"])).toBe("Pessoas");
    expect(seatsColumn(["Convidados", "Mesa"])).toBeNull(); // a name column, not a count
  });
});
