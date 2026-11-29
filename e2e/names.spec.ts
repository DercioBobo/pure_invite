import { expect, test, type Page } from "@playwright/test";
import { goStep, guestCount } from "./helpers";

const table = (page: Page) => page.locator("[data-guest-table]");
const newRow = (page: Page) => table(page).getByLabel("Novo convidado", { exact: true });

async function openGuestTable(page: Page) {
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await expect(page.locator("[data-page]")).toBeVisible();
  await goStep(page, "Convidados");
  await expect(table(page)).toBeVisible();
}

test("the guest table: type, Enter, paste lines, columns, import without losing the list", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openGuestTable(page);

  // Typing in the empty last row adds a guest; the invitation gets a name text automatically.
  await newRow(page).fill("Ana Machava");
  await guestCount(page, 1);
  await expect(page.locator("[data-field]")).toHaveCount(1);
  await page.keyboard.press("Enter"); // to the empty row again
  await newRow(page).fill("João Silva");
  await guestCount(page, 2);
  await expect(table(page).getByLabel("Nome, linha 2")).toBeFocused(); // the cursor follows the new guest

  // Several lines pasted into the empty row become several guests.
  await page.evaluate(() => navigator.clipboard.writeText("Rosa Tembe\nCarlos Mondlane\nFamília Machava\n"));
  await newRow(page).focus();
  await page.keyboard.press("Control+V");
  await guestCount(page, 5);
  await expect(table(page).getByText("3 linhas coladas.")).toBeVisible();

  // "Mesa" is there from the start; add another column and fill it.
  await expect(table(page).getByRole("columnheader", { name: /Mesa/ })).toBeVisible();
  await table(page).getByLabel("Mesa, linha 1").fill("4");
  await expect(table(page).getByLabel("Mesa, linha 1")).toHaveValue("4");
  await table(page).getByRole("button", { name: "Adicionar coluna" }).click();
  await table(page).getByLabel("Nome da coluna").fill("Telefone");
  await table(page).getByLabel("Nome da coluna").press("Enter");
  await expect(table(page).getByRole("columnheader", { name: /Telefone/ })).toBeVisible();
  await table(page).getByLabel("Telefone, linha 2").fill("84 123 4567");

  // Import with the list already there: it adds, and a repeated name is skipped.
  await table(page).getByRole("button", { name: "Importar convidados" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Lista de convidados").fill("Marta Sitoe\njoão silva\n");
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(dialog.getByText("A lista atual tem 5 convidados")).toBeVisible();
  await expect(dialog.getByLabel(/Ignorar 1 nome que já está na lista/)).toBeChecked();
  await dialog.getByRole("button", { name: "Juntar 1 convidado" }).click();
  await guestCount(page, 6);
  await expect(page.getByText(/1 nome repetido ficou de fora/)).toBeVisible();
  await expect(table(page).getByLabel("Nome, linha 1")).toHaveValue("Ana Machava"); // nothing was erased

  // Search, select two, delete them.
  await table(page).getByPlaceholder("Procurar na lista").fill("ma");
  await expect(table(page).locator("[data-row]")).toHaveCount(3); // Ana Machava, Família Machava, Marta Sitoe
  await table(page).getByPlaceholder("Procurar na lista").fill("");
  await table(page).getByLabel("Selecionar Rosa Tembe").check();
  await table(page).getByLabel("Selecionar Carlos Mondlane").check();
  page.once("dialog", (d) => d.accept());
  await table(page).getByRole("button", { name: "Apagar 2" }).click();
  await guestCount(page, 4);

  // The eye shows that guest's invitation.
  await table(page).getByRole("button", { name: "Ver o convite de Marta Sitoe", includeHidden: true }).click({ force: true });
  await expect(table(page)).toHaveCount(0);
  await expect(page.getByLabel("Convidado em pré-visualização").locator("option:checked")).toHaveText(/Marta Sitoe/);

  await page.screenshot({ path: "test-results/names-invite.png" });
  await page.getByRole("group", { name: "Ver" }).getByRole("button", { name: "Lista" }).click();
  await expect(page.getByRole("group", { name: "Ver" }).getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(700, 600);
  await page.screenshot({ path: "test-results/names-table.png" });
  expect(errors).toEqual([]);
});

test("a long list stays fast: 1,000 guests, only the visible rows are drawn", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openGuestTable(page);
  await page.evaluate(() => navigator.clipboard.writeText(Array.from({ length: 1000 }, (_, i) => `Convidado ${i + 1}`).join("\n")));
  await newRow(page).focus();
  await page.keyboard.press("Control+V");
  await guestCount(page, 1000);
  expect(await table(page).locator("[data-row]").count()).toBeLessThan(80);

  // Scroll to the end: the last guests are there.
  await table(page).getByRole("grid").evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(table(page).getByLabel("Nome, linha 1000")).toHaveValue("Convidado 1000");
});
