import { expect, test, type Page } from "@playwright/test";

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  const sheet = page.locator("[data-page]");
  const box = (await sheet.boundingBox())!;
  // Off-centre on purpose, so snapping has work to do.
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.41);
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Nome");
  return { sheet, box };
}

const num = async (page: Page, label: string) => parseFloat(await page.getByLabel(label).inputValue());

test("undo/redo, duplicate and snapping", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { box } = await start(page);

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
  const grabX = fb.x + fb.width / 2;
  const grabY = fb.y + fb.height / 2;
  await page.mouse.move(grabX, grabY);
  await page.mouse.down();
  const targetX = box.x + box.width / 2 + 3; // 3 px off centre
  await page.mouse.move(targetX, grabY + 40, { steps: 8 });
  await expect(page.locator("[data-guide]").first()).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-guide]")).toHaveCount(0);

  const x = await num(page, "X (mm)");
  const w = await num(page, "Largura (mm)");
  expect(Math.abs(x + w / 2 - 74)).toBeLessThan(0.15); // A5 is 148 mm wide

  // The whole drag is a single undo step.
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByLabel("X (mm)")).toHaveValue("20");

  expect(errors).toEqual([]);
});

test("prefix, uppercase and wrapping", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { box } = await start(page);

  await page.getByRole("button", { name: "Colar lista" }).click();
  await page
    .getByRole("dialog")
    .locator("textarea")
    .fill("Nome\tMesa\nAna Machava\t4\nMaria da Conceição Fernandes Machava Mondlane\t12\n");
  await page.getByRole("dialog").getByRole("button", { name: "Importar", exact: true }).click();

  // A second field for the table number: "MESA 4".
  await page.keyboard.press("Escape");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.83);
  await page.getByLabel("Nome do campo").fill("Mesa");
  await page.getByLabel("Vem da coluna").selectOption("Mesa");
  await page.getByLabel("Antes do valor").fill("Mesa ");
  await page.getByLabel("MAIÚSCULAS").check();
  await page.getByLabel("Tipo de letra").selectOption("prata");
  await expect(page.getByText(/^Tamanho usado/)).toBeVisible();

  // Long name on two lines instead of shrinking.
  await page.locator('[data-field="f1"]').click();
  await page.getByRole("button", { name: "mais longo" }).click();
  const shrunk = await page.getByText(/^Tamanho usado/).textContent();
  await page.getByLabel("Quando o texto é comprido").selectOption("wrap");
  await page.getByLabel("Altura (mm)").fill("24");
  await expect(page.getByText(/· 2 linhas/)).toBeVisible();
  const wrapped = await page.getByText(/^Tamanho usado/).textContent();
  expect(parseFloat(wrapped!.match(/[\d.]+/)![0])).toBeGreaterThan(parseFloat(shrunk!.match(/[\d.]+/)![0]));

  // After a test PDF the page shows the comparison; both ways back to editing must work.
  await page.getByRole("button", { name: "PDF de teste" }).click();
  await expect(page.locator("[data-field]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-field]")).toHaveCount(2);
  await page.getByLabel("Comparar com o PDF").selectOption("difference");
  await page.getByRole("button", { name: "Voltar a editar" }).click();
  await expect(page.locator("[data-field]")).toHaveCount(2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: "test-results/step3.png" });

  expect(errors).toEqual([]);
});
