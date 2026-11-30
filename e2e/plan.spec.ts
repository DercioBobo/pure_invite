import { expect, test, type Page } from "@playwright/test";
import { goStep, pasteGuests } from "./helpers";

const plan = (page: Page) => page.locator("[data-floor-plan]");
const tableAt = (page: Page, t: string) => plan(page).locator(`[data-plan-item][data-table="${t}"]`);

test("room plan: template, tables linked to the guest list, editing, export and autosave", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await pasteGuests(page, "Nome\tMesa\tNr de convidados\nAna Machava\t1\t\nJoão e Marta Silva\t1\t\nFamília Sitoe\t2\t5\nRui Tembe\t3\t\n");

  // The left panel folds away for more room, and comes back.
  await page.getByRole("button", { name: "Esconder o painel" }).click();
  await expect(page.locator("[data-left-panel=hidden]")).toBeVisible();
  await page.getByRole("button", { name: "Mostrar o painel Convidados" }).click();
  await expect(page.getByRole("button", { name: "Esconder o painel" })).toBeVisible();

  await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Planta" }).click();

  // Start from a template (the list's own tables are offered too).
  await expect(plan(page).locator('[data-template="list"]')).toContainText("3 mesas");
  await plan(page).locator('[data-template="classic"]').click();
  await expect(plan(page).locator('[data-plan-item][data-kind="round"]')).toHaveCount(12);
  await expect(plan(page).locator("[data-plan-seats]")).toHaveAttribute("data-plan-seats", "120"); // the mesa de honra is for the hosts

  // Each table shows its people out of its chairs: "João e Marta" count as 2.
  await expect(tableAt(page, "1")).toHaveAttribute("data-plan-count", "3/10");
  await expect(tableAt(page, "2")).toHaveAttribute("data-plan-count", "5/10");
  await expect(tableAt(page, "7")).toHaveAttribute("data-plan-count", "0/10");

  // The mesa de honra is the hosts' table: no count, no guests needed.
  const head = plan(page).locator('[data-plan-item][data-kind="head"]');
  await expect(head).not.toHaveAttribute("data-plan-count", /./);
  await head.click();
  await expect(plan(page).locator("[data-host-table]")).toContainText("A mesa dos anfitriões");

  // Fewer chairs than people: the table turns red and the summary says so.
  await tableAt(page, "2").click();
  const panel = plan(page).locator("[data-plan-panel]");
  await expect(panel).toContainText("5 pessoas em 10 lugares");
  await expect(panel).toContainText("Família Sitoe");
  await panel.getByLabel("Forma da mesa").getByRole("button", { name: "Quadrada" }).click();
  await panel.getByLabel("Lugares", { exact: true }).fill("4");
  await expect(tableAt(page, "2")).toHaveAttribute("data-plan-over", "true");
  await expect(panel).toContainText("Faltam 1 lugar");
  await page.keyboard.press("Escape");
  await expect(plan(page).locator("[data-plan-summary]")).toContainText("Cheias demais");

  // Renaming a table moves its guests with it (no question).
  await tableAt(page, "3").click();
  await panel.getByLabel("Mesa", { exact: true }).fill("Noivos");
  await panel.getByLabel("Mesa", { exact: true }).press("Enter");
  await expect(tableAt(page, "Noivos")).toHaveAttribute("data-plan-count", "1/10");

  // Tables on the plan are tables in «Mesas», even with nobody there yet.
  await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Mesas" }).click();
  await expect(page.locator('[data-table-card="Mesa 7"]')).toContainText("Ainda ninguém");
  await expect(page.locator('[data-table-card="Noivos"]')).toContainText("Rui Tembe");
  await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Planta" }).click();

  // Add a bar from the palette, then delete it with the keyboard.
  const items = await plan(page).locator("[data-plan-item]").count();
  await plan(page).getByRole("button", { name: "Bar" }).click();
  await expect(plan(page).locator("[data-plan-item]")).toHaveCount(items + 1);
  await page.keyboard.press("Delete");
  await expect(plan(page).locator("[data-plan-item]")).toHaveCount(items);

  // Drag a table; undo puts it back.
  const t1 = tableAt(page, "1");
  const start = await t1.getAttribute("data-pos");
  const box = (await t1.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 6 });
  await page.mouse.up();
  const [x0] = start!.split(",").map(Number);
  const [x1] = (await t1.getAttribute("data-pos"))!.split(",").map(Number);
  expect(x1 - x0).toBeGreaterThan(60);
  await page.keyboard.press("Control+z");
  await expect(t1).toHaveAttribute("data-pos", start!);

  // A set of tables takes the free numbers (3 was renamed "Noivos").
  await plan(page).getByRole("button", { name: /3 redondas em fila/ }).click();
  for (const n of ["3", "13", "14"]) await expect(tableAt(page, n)).toHaveCount(1);
  await page.keyboard.press("Escape");

  await page.screenshot({ path: "test-results/plan.png" });

  // Download as PDF and as an image.
  await plan(page).locator("[data-plan-download]").click();
  const pdf = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "PDF com os convidados de cada mesa" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/Planta da sala\.pdf$/);
  await plan(page).locator("[data-plan-download]").click();
  const png = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /Imagem/ }).click();
  expect((await png).suggestedFilename()).toMatch(/\.png$/);

  // Deleting a table with guests asks, then they stay on the list without a table.
  await tableAt(page, "1").click();
  let asked = "";
  page.once("dialog", (d) => ((asked = d.message()), d.accept()));
  await page.keyboard.press("Delete");
  await expect(tableAt(page, "1")).toHaveCount(0);
  expect(asked).toContain("3 pessoas ficam na lista, sem mesa");

  // The guest moved with the renamed table; the deleted table's guests have none.
  await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Lista" }).click();
  await expect(page.locator("[data-guest-table]").getByLabel("Mesa, linha 4")).toHaveValue("Noivos");
  await expect(page.locator("[data-guest-table]").getByLabel("Mesa, linha 1")).toHaveValue("");

  // The Mesa cell lists the tables (plan ones too); a full table can't be picked.
  const cell1 = page.locator("[data-guest-table]").getByLabel("Mesa, linha 1");
  await cell1.click();
  const picker = page.locator("[data-table-picker]");
  await expect(picker.locator('[data-option="Mesa 2"]')).toHaveAttribute("aria-disabled", "true");
  await expect(picker.locator('[data-option="Mesa 7"]')).toContainText("0/10 lugares");
  await picker.locator('[data-option="Mesa 2"]').click({ force: true });
  await expect(cell1).toHaveValue("");
  await picker.locator('[data-option="Mesa 7"]').click();
  await expect(cell1).toHaveValue("7");
  await expect(picker).toHaveCount(0);
  // Typing narrows the list; a new name is allowed.
  await cell1.fill("Noi");
  await expect(picker.locator("[data-option]")).toHaveText([/Noivos/]);
  await cell1.fill("7");

  // Saved with the project.
  await page.waitForTimeout(1500);
  await page.reload();
  await goStep(page, "Convidados");
  await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Planta" }).click();
  await expect(plan(page).locator("[data-plan-item]")).toHaveCount(items + 2);
  await expect(tableAt(page, "2")).toHaveAttribute("data-plan-over", "true");

  expect(errors).toEqual([]);
});
