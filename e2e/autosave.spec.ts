import { expect, test } from "@playwright/test";

test("work survives a page reload, and 'Começar de novo' clears it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  const sheet = page.locator("[data-page]");
  const box = (await sheet.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.41);

  await page.getByRole("button", { name: "Colar lista" }).click();
  await page.getByRole("dialog").locator("textarea").fill("Nome\tMesa\nAna Machava\t4\nJoão Silva\t7\n");
  await page.getByRole("dialog").getByRole("button", { name: "Importar", exact: true }).click();

  // Change something on the field so we can check it comes back.
  await page.getByLabel("X (mm)").fill("25");
  await page.getByLabel("Cor").first().fill("#aa0000");
  await expect(page.getByText(/^Guardado às/)).toBeVisible();
  await page.waitForTimeout(1200); // let the debounced save of the last edit land

  await page.reload();
  await expect(page.getByText(/Recuperámos o seu trabalho/)).toBeVisible();
  await expect(sheet).toBeVisible();
  await expect(page.getByText("2 convidados")).toBeVisible();
  await page.getByRole("button", { name: /^Nome/ }).click();
  await expect(page.getByLabel("X (mm)")).toHaveValue("25");
  await expect(page.getByLabel("Vem da coluna")).toHaveValue("Nome");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Começar de novo" }).click();
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();
  await expect(page.getByText(/Recuperámos/)).toHaveCount(0);

  expect(errors).toEqual([]);
});
