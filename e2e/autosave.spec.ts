import { expect, test } from "@playwright/test";
import { goStep, guestCount, openMore, openSection, pasteGuests, startWithSample } from "./helpers";

test("work survives a page reload, and 'Começar de novo' clears it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await startWithSample(page);
  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\nJoão Silva\t7\n");

  // Change something on the field so we can check it comes back.
  await goStep(page, "Convite");
  await page.locator('[data-field="f1"]').click();
  await openMore(page);
  await page.getByLabel("X (mm)").fill("25");
  await openSection(page, "Cor");
  await page.getByLabel("Cor", { exact: true }).fill("#aa0000");
  await expect(page.getByText(/^Guardado às/)).toBeVisible();
  await page.waitForTimeout(1200); // let the debounced save of the last edit land

  await page.reload();
  await expect(page.getByText(/Recuperámos «Convite 1»/)).toBeVisible();
  await guestCount(page, 2);
  await goStep(page, "Convite");
  await expect(page.locator("[data-page]")).toBeVisible();
  await page.locator('[data-field="f1"]').click();
  await openMore(page);
  await expect(page.getByLabel("X (mm)")).toHaveValue("25");
  await expect(page.getByLabel("O que escrever")).toHaveValue("Nome");

  await goStep(page, "Convite");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Começar de novo" }).click();
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();
  await expect(page.getByText(/Recuperámos/)).toHaveCount(0);

  expect(errors).toEqual([]);
});
