import { expect, test, type Page } from "@playwright/test";
import { goStep, guestCount } from "./helpers";

const table = (page: Page) => page.locator("[data-guest-table]");
const newRow = (page: Page) => table(page).getByLabel("Novo convidado", { exact: true });

test("tables: Mesa column by default, filter, add to a table, place cards, print and export", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convidados");

  // Mesa is a column from the start.
  await expect(table(page).getByRole("columnheader", { name: /Mesa/ })).toBeVisible();

  // Paste names and tables together (as copied from Excel).
  await page.evaluate(() =>
    navigator.clipboard.writeText("Ana Machava\t4\nJoão Silva\tMesa 4\nRosa Tembe\t2\nCarlos Mondlane\t\nFamília Sitoe\tMesa das Rosas\n"),
  );
  await newRow(page).focus();
  await page.keyboard.press("Control+V");
  await guestCount(page, 5);

  // Filter by table: "4" and "Mesa 4" are the same table.
  const filter = table(page).getByLabel("Filtrar por mesa");
  await expect(filter.locator("option")).toHaveText(["Todas as mesas", "Mesa 2 (1)", "Mesa 4 (2)", "Mesa das Rosas (1)", "Sem mesa (1)"]);
  await filter.selectOption({ label: "Mesa 4 (2)" });
  await expect(table(page).locator("[data-row]")).toHaveCount(2);
  await expect(table(page).locator("[data-table-filter]")).toHaveAttribute("data-table-filter", "Mesa 4");

  // A name typed while a table is shown goes to that table.
  await newRow(page).fill("Marta Sitoe");
  await guestCount(page, 6);
  await expect(table(page).getByLabel("Mesa, linha 6")).toHaveValue("4");
  await table(page).getByRole("button", { name: "Mostrar todas as mesas" }).click();
  await expect(table(page).locator("[data-row]")).toHaveCount(6);

  // Select guests and put them at a table.
  await table(page).getByLabel("Selecionar Carlos Mondlane").check();
  await table(page).getByLabel("Selecionar Rosa Tembe").check();
  await table(page).getByRole("button", { name: "Pôr na mesa" }).click();
  await table(page).getByLabel("Mesa para os convidados selecionados").fill("7");
  await table(page).getByRole("button", { name: "Pôr 2 na mesa" }).click();
  await expect(table(page).getByText("2 convidados na Mesa 7.")).toBeVisible();
  await expect(table(page).getByLabel("Mesa, linha 4")).toHaveValue("7");

  // Clicking a table in a row shows everyone at that table.
  await table(page).getByLabel("Mesa, linha 3").hover();
  await table(page).getByRole("button", { name: "Ver a Mesa 7" }).first().click();
  await expect(table(page).locator("[data-row]")).toHaveCount(2);
  await table(page).getByRole("button", { name: "Mostrar todas as mesas" }).click();

  // The tables view: one card per table; a card opens the list for that table.
  await table(page).getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Mesas" }).click();
  await expect(table(page).locator("[data-table-card]")).toHaveCount(3);
  await expect(table(page).locator("[data-tables-summary]")).toHaveText("6 convidados em 3 mesas.");
  await page.screenshot({ path: "test-results/tables-view.png" });
  await table(page).locator('[data-table-card="Mesa 4"]').click();
  await expect(table(page).locator("[data-row]")).toHaveCount(3);

  // Print: a PDF of the table plan, and the Excel export.
  await table(page).getByRole("button", { name: "Imprimir mesas" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("6 convidados em 3 mesas", { exact: false })).toBeVisible();
  let download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Descarregar PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/Plano de mesas\.pdf$/);

  await table(page).getByRole("button", { name: "Imprimir mesas" }).click();
  await dialog.getByLabel(/Um cartão por mesa/).check();
  download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Descarregar PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/Cartões das mesas\.pdf$/);

  await table(page).getByRole("button", { name: "Imprimir mesas" }).click();
  download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Exportar Excel" }).click();
  expect((await download).suggestedFilename()).toMatch(/Convidados por mesa\.xlsx$/);

  expect(errors).toEqual([]);
});
