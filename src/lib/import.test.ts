import { describe, expect, it } from "vitest";
import { applyImport, countDuplicates, parseText, planImport, type GuestList } from "./guests";

const list: GuestList = {
  columns: ["Nome", "Mesa", "Telefone"],
  rows: [
    { Nome: "Ana Machava", Mesa: "4", Telefone: "84 123 4567" },
    { Nome: "João Silva", Mesa: "7", Telefone: "" },
  ],
  ids: ["a", "b"],
};

describe("planImport", () => {
  it("sends a plain list of names (no title row) to the name column", () => {
    const plan = planImport(parseText("Rosa Tembe\nCarlos Mondlane\n"), false, list, "Nome");
    expect(plan.rows).toEqual([["Rosa Tembe"], ["Carlos Mondlane"]]);
    expect(plan.targets).toEqual([{ kind: "existing", column: "Nome" }]);
  });

  it("matches titled columns by meaning and proposes new columns for the rest", () => {
    const plan = planImport(parseText("Nome do convidado\tTelemóvel\tDieta\nMarta\t82 000 0000\tvegetariana\n"), true, list, "Nome");
    expect(plan.headers).toEqual(["Nome do convidado", "Telemóvel", "Dieta"]);
    expect(plan.targets).toEqual([
      { kind: "existing", column: "Nome" },
      { kind: "existing", column: "Telefone" },
      { kind: "new", name: "Dieta" },
    ]);
  });

  it("for a brand-new list, every column is new", () => {
    const plan = planImport(parseText("Nome\tMesa\nAna\t4\n"), true, null, null);
    expect(plan.targets).toEqual([
      { kind: "new", name: "Nome" },
      { kind: "new", name: "Mesa" },
    ]);
  });
});

describe("applyImport", () => {
  it("adds to the list by default, keeping the guests already there (and their ids)", () => {
    const plan = planImport(parseText("Rosa Tembe\nCarlos Mondlane\n"), false, list, "Nome");
    const { list: next, added } = applyImport(list, plan, { mode: "append", nameColumn: "Nome", skipDuplicates: true });
    expect(added).toBe(2);
    expect(next.rows.map((r) => r.Nome)).toEqual(["Ana Machava", "João Silva", "Rosa Tembe", "Carlos Mondlane"]);
    expect(next.ids.slice(0, 2)).toEqual(["a", "b"]);
    expect(next.rows[2]).toEqual({ Nome: "Rosa Tembe", Mesa: "", Telefone: "" });
  });

  it("skips names already on the list (ignoring accents and case) when asked", () => {
    const plan = planImport(parseText("joao silva\nRosa Tembe\n"), false, list, "Nome");
    expect(countDuplicates(list, plan, "Nome")).toBe(1);
    const skip = applyImport(list, plan, { mode: "append", nameColumn: "Nome", skipDuplicates: true });
    expect(skip).toMatchObject({ added: 1, duplicates: 1 });
    const keep = applyImport(list, plan, { mode: "append", nameColumn: "Nome", skipDuplicates: false });
    expect(keep.added).toBe(2);
  });

  it("adds new columns, ignores skipped ones, and can replace the whole list", () => {
    const plan = planImport(parseText("Nome\tDieta\tNotas\nMarta\tvegetariana\tx\n"), true, list, "Nome");
    plan.targets[2] = { kind: "skip" };
    const added = applyImport(list, plan, { mode: "append", nameColumn: "Nome", skipDuplicates: true });
    expect(added.list.columns).toEqual(["Nome", "Mesa", "Telefone", "Dieta"]);
    expect(added.list.rows[0].Dieta).toBe(""); // existing guests get the new column, empty
    expect(added.list.rows[2]).toMatchObject({ Nome: "Marta", Dieta: "vegetariana" });

    const replaced = applyImport(list, plan, { mode: "replace", nameColumn: "Nome", skipDuplicates: true });
    expect(replaced.list.rows).toHaveLength(1);
    expect(replaced.list.columns).toEqual(["Nome", "Dieta", "Mesa"]); // a new list always has a table column
  });
});
