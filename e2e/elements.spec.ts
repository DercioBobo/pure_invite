import { expect, test, type Page } from "@playwright/test";
import { addElement, addOption, goStep, guestCount, openSection, pasteGuests, startWithSample } from "./helpers";

// A 2×1 PNG: twice as wide as it is tall.
const PNG_2x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAOAgH/2bl8MAAAAABJRU5ErkJggg==", "base64");

const table = (page: Page) => page.locator("[data-guest-table]");

test("Nr de convidados: «Válido para N pessoas», numbers only, counted from the name when empty", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");
  const elements = page.getByRole("region", { name: "Elementos" });

  // Not in the list yet: the element is not offered, and the panel says when it will be.
  await expect(await addOption(page, "Nr convidados")).toBeDisabled();
  await expect(elements.getByText("Com a coluna «Nr de convidados» na lista")).toBeVisible();

  // A list with the column: an empty cell counts from the name; numbers only.
  await pasteGuests(page, "Nome\tMesa\tNr de convidados\nFamília Sitoe\t\t\n");
  await guestCount(page, 1);
  const seats = table(page).getByLabel("Nr de convidados, linha 1");
  await expect(seats).toHaveAttribute("data-seats-guess", "2"); // "Família" → 2 until a number is written
  await seats.pressSequentially("abc");
  await expect(seats).toHaveValue(""); // numbers only
  await seats.fill("5");
  await expect(seats).toHaveValue("5");

  await goStep(page, "Convite");
  await addElement(page, "Nr convidados");
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Nr de convidados");
  await expect(page.getByLabel("O que escrever")).toHaveValue("Nr de convidados");
  await expect(page.locator("[data-field]")).toHaveCount(2); // the name + Nr de convidados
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
  await openSection(page, "Mostrar em");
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

test("Mesa and Local elements, and Link only when the invite is in the account", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");
  const elements = page.getByRole("region", { name: "Elementos" });

  // No tables in the list yet: no «Mesa» element.
  await expect(await addOption(page, "Mesa")).toBeDisabled();

  // Link: only once the invite is in the account (each guest's link comes from there).
  await expect(await addOption(page, "Link")).toBeDisabled();
  await expect(await addOption(page, "QR code")).toBeDisabled();
  await expect(elements.getByText("Depois de guardar o convite na conta")).toHaveCount(3); // QR, Link, Lista de presentes

  // Guests with tables: «Mesa» appears.
  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\nRui Tembe\t\n");
  await goStep(page, "Convite");
  await expect(page.locator("[data-field]")).toHaveCount(1); // the name added for the list
  await addElement(page, "Mesa");
  await expect(page.getByLabel("O que escrever")).toHaveValue("Mesa");
  await expect(page.locator("[data-field]").last()).toHaveAttribute("data-shows", "Mesa 4");

  // Local: a text with the venue's map behind it; an address becomes a Google Maps search.
  await addElement(page, "Local");
  await expect(page.getByLabel("O que escrever")).toHaveCount(0);
  await expect(elements.getByText("Falta o local no mapa")).toBeVisible();
  await page.getByLabel("Local no mapa").fill("Jardim Tunduru, Maputo");
  await expect(page.locator("[data-map-open]")).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=Jardim%20Tunduru%2C%20Maputo");
  await page.getByLabel("Local no mapa").fill("https://maps.app.goo.gl/AbC123");
  await expect(page.locator("[data-map-open]")).toHaveAttribute("href", "https://maps.app.goo.gl/AbC123");
  await expect(elements.getByText("Mapa do local")).toBeVisible();
  await expect(page.locator("[data-field]").last()).toHaveAttribute("data-shows", "Ver no mapa");

  // Icon: Local starts with icon and text; it can be text only or icon only.
  const icons = page.getByRole("group", { name: "Ícone" });
  await expect(page.locator('[data-icon="map"]')).toHaveCount(1);
  await icons.getByTitle("Só o texto").click();
  await expect(page.locator('[data-icon="map"]')).toHaveCount(0);
  // Icon and text: the icon can go before, after, above or below the text.
  await icons.getByTitle("O ícone e o texto").click();
  const where = page.getByRole("group", { name: "Posição do ícone" });
  const iconBox = async () => (await page.locator('[data-icon="map"]').boundingBox())!;
  const before = await iconBox();
  await where.getByTitle("Em cima do texto").click();
  const above = await iconBox();
  expect(above.y).toBeLessThan(before.y);
  await where.getByTitle("Depois do texto").click();
  expect((await iconBox()).x).toBeGreaterThan(before.x);
  await icons.getByTitle("Só o ícone").click();
  await expect(where).toHaveCount(0);
  await expect(page.locator('[data-icon="map"]')).toHaveCount(1);
  await expect(page.locator("[data-field]").last()).toHaveAttribute("data-shows", "");
  expect(errors).toEqual([]);
});

test("Outro link: any web address, with the icon of one's choice; the gift list waits for the account", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");
  const elements = page.getByRole("region", { name: "Elementos" });

  await expect(await addOption(page, "Lista de presentes")).toBeDisabled();
  await page.keyboard.press("Escape");

  await addElement(page, "Outro link");
  await expect(page.getByLabel("O que escrever")).toHaveCount(0);
  await expect(elements.getByText("Falta o link")).toBeVisible();
  await page.getByLabel("Texto", { exact: true }).fill("Ver as fotos");
  await page.getByRole("textbox", { name: "Link", exact: true }).fill("noivos.co.mz/fotos");
  await expect(page.locator("[data-href-open]")).toHaveAttribute("href", "https://noivos.co.mz/fotos");
  await expect(elements.getByText("noivos.co.mz/fotos")).toBeVisible();
  await expect(page.locator("[data-field]").last()).toHaveAttribute("data-shows", "Ver as fotos");

  // A chain-link icon to start; any of the others can be chosen.
  await expect(page.locator('[data-icon="link"]')).toHaveCount(1);
  await page.getByRole("group", { name: "Escolher ícone" }).getByRole("button", { name: "Fotos" }).click();
  await expect(page.locator('[data-icon="camera"]')).toHaveCount(1);
  await expect(page.locator('[data-icon="link"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("WhatsApp: a text that opens a chat with the hosts, the message written for each guest", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\n");
  await goStep(page, "Convite");

  await addElement(page, "WhatsApp");
  const elements = page.getByRole("region", { name: "Elementos" });
  await expect(page.getByLabel("Nome do campo")).toHaveValue("WhatsApp");
  await expect(page.getByLabel("O que escrever")).toHaveCount(0);
  await expect(elements.getByText("Falta o número de WhatsApp")).toBeVisible();
  await expect(page.locator('[data-icon="whatsapp"]')).toHaveCount(1);

  await page.getByLabel("Número de WhatsApp").fill("84 123 4567");
  await expect(page.getByText("Abre a conversa com +258841234567.")).toBeVisible();
  await expect(elements.getByText("WhatsApp +258841234567")).toBeVisible();
  const message = page.getByRole("textbox", { name: "Mensagem", exact: true });
  await expect(message).toHaveValue("Olá! Confirmo a presença de {Nome}.");
  await message.fill("Olá! Confirmo a presença de {Nome}, mesa ");
  await message.press("End");
  await page.getByRole("button", { name: "{Mesa}" }).click();
  await expect(message).toHaveValue("Olá! Confirmo a presença de {Nome}, mesa {Mesa}");
  await expect(page.locator("[data-whatsapp-example]")).toContainText("Olá! Confirmo a presença de Ana Machava, mesa 4");
  await expect(page.locator("[data-whatsapp-open]")).toHaveAttribute(
    "href",
    "https://wa.me/258841234567?text=Ol%C3%A1!%20Confirmo%20a%20presen%C3%A7a%20de%20Ana%20Machava%2C%20mesa%204",
  );
  await expect(page.locator("[data-field]").last()).toHaveAttribute("data-shows", "Confirmar presença por WhatsApp");
  expect(errors).toEqual([]);
});
