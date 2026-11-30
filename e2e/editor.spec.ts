import { expect, test, type Page } from "@playwright/test";
import { addElement, goStep, openMore, openSection, pasteGuests, showInvitation, startWithSample } from "./helpers";

const num = async (page: Page, label: string) => parseFloat(await page.getByLabel(label).inputValue());

test("undo/redo, duplicate and snapping", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Off-centre on purpose, so snapping has work to do.
  const { box } = await startWithSample(page, { x: 0.4, y: 0.41 });
  await openMore(page);

  // Undo / redo a position change.
  const x0 = await num(page, "X (mm)");
  await page.getByLabel("X (mm)").fill("20");
  await page.waitForTimeout(500); // edits within 0.4 s are grouped into one step
  await page.locator("header").click({ position: { x: 5, y: 5 } }); // move focus out of the input
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByLabel("X (mm)")).toHaveValue(String(x0));
  await page.keyboard.press("Control+Shift+Z");
  await expect(page.getByLabel("X (mm)")).toHaveValue("20");

  // Ctrl+D duplicates the selected field.
  await page.locator('[data-field="f1"]').click();
  await page.keyboard.press("Control+D");
  await expect(page.getByRole("button", { name: /Nome \(cópia\)/ })).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(page.getByRole("button", { name: /Nome \(cópia\)/ })).toHaveCount(0);

  // Drag the field so its centre passes near the page centre: a guide appears and it snaps.
  const field = page.locator('[data-field="f1"]');
  const fb = (await field.boundingBox())!;
  const grabY = fb.y + fb.height / 2;
  await page.mouse.move(fb.x + fb.width / 2, grabY);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 3, grabY + 40, { steps: 8 }); // 3 px off centre
  await expect(page.locator("[data-guide]").first()).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-guide]")).toHaveCount(0);

  await openMore(page);
  const x = await num(page, "X (mm)");
  const w = await num(page, "Largura (mm)");
  expect(Math.abs(x + w / 2 - 74)).toBeLessThan(0.15); // A5 is 148 mm wide

  // The whole drag is a single undo step.
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByLabel("X (mm)")).toHaveValue("20");

  expect(errors).toEqual([]);
});

test("prefix, uppercase, wrapping, and leaving the print check", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { box } = await startWithSample(page);
  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\nMaria da Conceição Fernandes Machava Mondlane\t12\n");

  // Outside the Convite step a click on the invitation does not add a text.
  await showInvitation(page);
  await page.keyboard.press("Escape");
  await page.mouse.click(box.x + 10, box.y + 10);
  await expect(page.locator("[data-field]")).toHaveCount(1);

  // A second field for the table number: "MESA 12".
  await goStep(page, "Convite");
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height * 0.83);
  await page.getByLabel("O que escrever").selectOption("Mesa");
  await openMore(page);
  await page.getByLabel("Antes do valor").fill("Mesa ");
  await openSection(page, "Fonte");
  await page.getByLabel("Maiúsculas").check();
  await page.getByRole("radio", { name: "Prata" }).click();
  await expect(page.getByRole("radio", { name: "Prata" })).toHaveAttribute("aria-checked", "true");

  // Long name on two lines instead of shrinking.
  await page.locator('[data-field="f1"]').click();
  await page.getByRole("button", { name: "mais longo" }).click();
  const shrunkText = await page.getByText(/^Reduzido para/).textContent();
  const shrunk = parseFloat(shrunkText!.match(/[\d.]+/)![0]);
  await openSection(page, "Disposição");
  await page.getByRole("button", { name: "Mais linhas" }).click();
  await openMore(page);
  await page.getByLabel("Altura (mm)").fill("24");
  await expect(page.getByText(/2 linhas/)).toBeVisible();
  const hint = (await page.getByText(/2 linhas/).textContent())!;
  const wrapped = /Reduzido para ([\d.]+)/.exec(hint)?.[1];
  expect(wrapped ? parseFloat(wrapped) : 30).toBeGreaterThan(shrunk);

  // After a print check the page shows the comparison; both ways back to editing work.
  await goStep(page, "Enviar");
  await page.getByRole("button", { name: "Verificar a impressão" }).click();
  await expect(page.locator("[data-output]")).toBeVisible({ timeout: 15000 }); // the PDF is ready
  await expect(page.locator("[data-field]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-field]")).toHaveCount(2);
  await page.getByRole("button", { name: "Verificar a impressão" }).click();
  await page.getByRole("button", { name: "Voltar a editar" }).click();
  await expect(page.locator("[data-field]")).toHaveCount(2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/step3.png" });

  expect(errors).toEqual([]);
});

test("the invitation can be downloaded as it is, with or without a guest list", async ({ page }) => {
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");

  // No guests, no elements yet: the design alone downloads from the Convite step.
  const first = page.waitForEvent("download");
  await page.locator("[data-download-current]").click();
  const d1 = await first;
  expect(d1.suggestedFilename()).toMatch(/^convite-.+\.pdf$/);
  const fs = await import("node:fs/promises");
  expect((await fs.readFile((await d1.path())!)).subarray(0, 5).toString()).toBe("%PDF-");

  // Enviar without a list offers the download instead of a disabled button.
  await addElement(page, "Texto");
  await goStep(page, "Enviar");
  await expect(page.getByRole("button", { name: /Gerar convites/ })).toHaveCount(0);
  const second = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descarregar o convite" }).click();
  expect((await second).suggestedFilename()).toMatch(/\.pdf$/);

  // With a list: all invitations, or only the one on screen (named after that guest).
  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\nRui Sitoe\t2\n");
  await goStep(page, "Enviar");
  await expect(page.getByRole("button", { name: "Gerar convites (2)" })).toBeEnabled();
  const third = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descarregar só este" }).click();
  expect((await third).suggestedFilename()).toBe("convite-Ana Machava.pdf");
});

test("the Texto button adds texts that never land on top of each other", async ({ page }) => {
  await page.goto("/criar");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  await goStep(page, "Convite");
  for (let i = 0; i < 3; i++) await addElement(page, "Texto");
  const boxes = await page.locator("[data-field]").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  expect(boxes).toHaveLength(3);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      expect(a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right).toBe(false);
    }
});
