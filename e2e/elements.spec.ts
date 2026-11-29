import { expect, test, type Page } from "@playwright/test";
import { goStep, guestCount, pasteGuests, startWithSample } from "./helpers";

// A 2×1 PNG: twice as wide as it is tall.
const PNG_2x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAOAgH/2bl8MAAAAABJRU5ErkJggg==", "base64");

const table = (page: Page) => page.locator("[data-guest-table]");

test("Pessoas: «Válido para N pessoas» from a Pessoas column; the name still shows", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");

  await page.getByRole("button", { name: "Pessoas", exact: true }).click();
  await expect(page.locator("[data-field]")).toHaveCount(1);
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Pessoas");
  await expect(page.getByLabel("O que escrever")).toHaveValue("Pessoas");

  // The list has a Pessoas column; typing a guest still adds the name to the invitation.
  await goStep(page, "Convidados");
  await expect(table(page).getByRole("columnheader", { name: /Pessoas/ })).toBeVisible();
  await table(page).getByLabel("Novo convidado", { exact: true }).fill("Família Sitoe");
  await guestCount(page, 1);
  await table(page).getByLabel("Pessoas, linha 1").fill("5");
  await expect(page.locator("[data-field]")).toHaveCount(2);

  await goStep(page, "Convite");
  await page.screenshot({ path: "test-results/elements-pessoas.png" });
  await goStep(page, "Convidados");

  // The Mesas view counts people, not invites.
  await table(page).getByLabel("Mesa, linha 1").fill("3");
  await table(page).getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Mesas" }).click();
  await expect(table(page).locator('[data-table-card="Mesa 3"] [data-table-people]')).toHaveText("5 pessoas");
  expect(errors).toEqual([]);
});

test("Imagem: a picture on every invite, resized without stretching", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");

  await page.locator("[data-image-file]").setInputFiles({ name: "monograma.png", mimeType: "image/png", buffer: PNG_2x1 });
  await expect(page.locator("[data-image]")).toHaveCount(1);
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Imagem");
  await expect(page.getByRole("button", { name: "Trocar imagem" })).toBeVisible();

  const box = page.locator("[data-field]");
  const ratio = async () => {
    const b = (await box.boundingBox())!;
    return b.width / b.height;
  };
  expect(await ratio()).toBeCloseTo(2, 1);

  // Dragging the corner keeps the proportions.
  const handle = page.getByLabel("Redimensionar");
  const h = (await handle.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 60, h.y + 5, { steps: 5 });
  await page.mouse.up();
  expect(await ratio()).toBeCloseTo(2, 1);

  // The picture survives into the PDF (print check builds the real PDF).
  await goStep(page, "Enviar");
  await page.getByRole("button", { name: "Verificar a impressão" }).click();
  await expect(page.locator("[data-output]")).toBeVisible({ timeout: 15000 });
  expect(errors).toEqual([]);
});

test("Mostrar em: an element only on some invites, chosen by a column", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await startWithSample(page);
  await pasteGuests(page, "Nome\tVIP\nAna Machava\tx\nJoão Silva\t\nRosa Tembe\tsim\n");
  await goStep(page, "Convite");

  await page.locator("[data-image-file]").setInputFiles({ name: "selo.png", mimeType: "image/png", buffer: PNG_2x1 });
  await expect(page.locator("[data-image]")).toHaveCount(1);
  const panel = page.locator("aside").filter({ has: page.getByLabel("Nome do campo") });
  await panel.getByRole("group", { name: "Mostrar em" }).getByRole("button", { name: "Só em alguns" }).click();
  await panel.getByLabel("Quando a coluna").selectOption("VIP");
  await expect(panel.locator("[data-showif-count]")).toHaveAttribute("data-showif-count", "2"); // anything written
  await panel.getByLabel("tem o valor").fill("X");
  await expect(panel.locator("[data-showif-count]")).toHaveAttribute("data-showif-count", "1"); // ignores case

  // On João's invite the picture is not printed: faded in the preview.
  await page.getByLabel("Convidado em pré-visualização").selectOption({ label: "2. João Silva" });
  await expect(page.locator("[data-image]")).toHaveAttribute("opacity", "0.18");
  await page.getByLabel("Convidado em pré-visualização").selectOption({ label: "1. Ana Machava" });
  await expect(page.locator("[data-image]")).toHaveAttribute("opacity", "1");
  await expect(page.getByText("Só «VIP» = X")).toBeVisible();
  await page.screenshot({ path: "test-results/convite-step.png" });
  expect(errors).toEqual([]);
});
