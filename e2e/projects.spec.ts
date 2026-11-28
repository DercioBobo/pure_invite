import { expect, test, type Page } from "@playwright/test";
import { startWithSample } from "./helpers";

const switcher = (page: Page) => page.locator("[data-project-switcher]");

async function openMenu(page: Page) {
  await switcher(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
}

test("two invitations: rename, create, the limit, switch, reload, delete", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startWithSample(page);
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Convite 1");

  // Rename the first invitation.
  await openMenu(page);
  await page.getByRole("menuitem", { name: "Mudar o nome" }).click();
  await page.getByLabel("Nome do convite").fill("Casamento Ana & João");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Casamento Ana & João");

  // A second invitation starts empty.
  await openMenu(page);
  await page.getByRole("menuitem", { name: "Novo convite" }).click();
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Convite 2");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await expect(page.locator("[data-field]")).toHaveCount(0);

  // Two is the limit: the menu explains it instead of offering "Novo convite".
  await openMenu(page);
  await expect(page.getByText("2 de 2")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Novo convite" })).toHaveCount(0);
  await expect(page.getByText(/Pode ter até 2 convites/)).toBeVisible();
  await page.screenshot({ path: "test-results/projects-menu.png" });

  // Switch back: the first invitation's work is all there.
  await page.getByRole("menuitemradio", { name: /Casamento Ana & João/ }).click();
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Casamento Ana & João");
  await expect(page.locator("[data-field]")).toHaveCount(1);

  // After a reload, the last open invitation comes back.
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Casamento Ana & João");
  await expect(page.getByText(/Recuperámos «Casamento Ana & João»/)).toBeVisible();

  // Delete the second one.
  await openMenu(page);
  await page.getByRole("menuitemradio", { name: /Convite 2/ }).click();
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Convite 2");
  await openMenu(page);
  await page.getByRole("menuitem", { name: "Apagar este convite" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Apagar convite" }).click();
  await expect(switcher(page)).toHaveAttribute("data-project-switcher", "Casamento Ana & João");
  await openMenu(page);
  await expect(page.getByText("1 de 2")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Novo convite" })).toBeVisible();

  expect(errors).toEqual([]);
});
