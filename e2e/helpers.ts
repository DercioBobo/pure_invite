import { expect, type Page } from "@playwright/test";

/** Opens one of the four steps from the top bar. */
export async function goStep(page: Page, label: "Design" | "Textos" | "Convidados" | "Gerar") {
  await page.getByRole("navigation", { name: "Passos" }).getByRole("button", { name: label, exact: true }).click();
}

/** Expands "Mais opções" in the field settings (position, minimum size…). */
export async function openMore(page: Page) {
  const toggle = page.getByRole("button", { name: "Mais opções" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

/** Loads the sample design and adds the first text field where the name goes. */
export async function startWithSample(page: Page, at = { x: 0.5, y: 0.41 }) {
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  const sheet = page.locator("[data-page]");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  await page.mouse.click(box.x + box.width * at.x, box.y + box.height * at.y);
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Nome");
  return { sheet, box };
}

export async function pasteGuests(page: Page, text: string) {
  await goStep(page, "Convidados");
  await page.getByRole("button", { name: "Colar lista" }).first().click();
  await page.getByRole("dialog").locator("textarea").fill(text);
  await page.getByRole("dialog").getByRole("button", { name: "Importar", exact: true }).click();
}

export const guestCount = (page: Page, n: number) => expect(page.locator(`[data-guest-count="${n}"]`)).toBeVisible();

export async function signOut(page: Page) {
  await page.locator("[data-account]").click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
}
