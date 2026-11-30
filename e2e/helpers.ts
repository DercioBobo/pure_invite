import { expect, type Page } from "@playwright/test";

/** Opens one of the four steps from the top bar. */
export async function goStep(page: Page, label: "Convite" | "Convidados" | "Enviar") {
  await page.getByRole("navigation", { name: "Passos" }).getByRole("button", { name: label, exact: true }).click();
}

/** Opens a folding section of the field settings ("Cor", "Disposição", "Mostrar em"…). */
export async function openSection(page: Page, name: "Fonte" | "Cor" | "Disposição" | "Mostrar em" | "Mais opções") {
  const toggle = name === "Mais opções" ? page.getByRole("button", { name }) : page.locator(`[data-section="${name}"] > button`);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

/** Expands "Mais opções" in the field settings (position, minimum size…). */
export const openMore = (page: Page) => openSection(page, "Mais opções");

/** Loads the sample design and adds the first text field where the name goes. */
export async function startWithSample(page: Page, at = { x: 0.5, y: 0.41 }) {
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  // A new design opens on Convite, ready to place the name.
  await expect(page.getByRole("navigation", { name: "Passos" }).getByRole("button", { name: "Convite", exact: true })).toHaveAttribute("aria-current", "step");
  const sheet = page.locator("[data-page]");
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  // A single click never adds a text (it could be a mistake); a double-click puts one exactly there.
  await page.mouse.click(box.x + box.width * at.x, box.y + box.height * at.y);
  await expect(page.locator("[data-field]")).toHaveCount(0);
  await page.mouse.dblclick(box.x + box.width * at.x, box.y + box.height * at.y);
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Nome");
  await expect(page.locator("[data-field]")).toHaveCount(1);
  return { sheet, box };
}

/** Imports guests by pasting text (Convidados → Importar convidados → preview → confirm). */
export async function pasteGuests(page: Page, text: string) {
  await goStep(page, "Convidados");
  await page.getByRole("button", { name: "Importar convidados" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Lista de convidados").fill(text);
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await dialog.getByRole("button", { name: /^(Juntar|Substituir)/ }).click();
  await expect(dialog).toHaveCount(0);
}

/** In the Convidados step, switches between the guest table and the invitation. */
export async function showInvitation(page: Page) {
  await page.getByRole("group", { name: "Ver" }).getByRole("button", { name: "Convite" }).click();
}

export const guestCount = (page: Page, n: number) => expect(page.locator(`[data-guest-count="${n}"]`)).toBeVisible();

export async function signOut(page: Page) {
  await page.locator("[data-account]").click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
}

/** Elementos → Adicionar: one of the elements to add (opens the list if needed). */
export async function addOption(page: Page, name: string) {
  const open = page.getByRole("region", { name: "Elementos" }).getByRole("button", { name: "Adicionar elemento" });
  if ((await open.getAttribute("aria-expanded")) !== "true") await open.click();
  return page.getByRole("group", { name: "Elementos para adicionar" }).getByRole("button", { name, exact: true });
}

/** Adds an element from Elementos → Adicionar. */
export async function addElement(page: Page, name: string) {
  await (await addOption(page, name)).click();
}
