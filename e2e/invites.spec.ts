import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { readFileSync } from "node:fs";

test("sample design → field → pasted guests → ZIP and combined PDF", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/");
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  const sheet = page.locator("[data-page]");
  await expect(sheet).toBeVisible();

  // Click where the dotted name line is (about 43% down the page) to add a field.
  const box = (await sheet.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.41);
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Nome");

  await page.getByRole("button", { name: "Colar lista" }).click();
  await page
    .getByRole("dialog")
    .locator("textarea")
    .fill("Nome\tMesa\nAna Machava\t4\nJoão Silva\t7\nMaria da Conceição Fernandes Machava Mondlane\t2\n");
  await page.getByRole("dialog").getByRole("button", { name: "Importar", exact: true }).click();
  await expect(page.getByText("3 convidados")).toBeVisible();
  await expect(page.getByLabel("Vem da coluna")).toHaveValue("Nome");

  // Preview the longest name and make a test PDF of it.
  await page.getByRole("button", { name: "mais longo" }).click();
  await page.getByRole("button", { name: "PDF de teste" }).click();
  await expect(page.getByLabel("Comparar com o PDF")).toBeVisible();
  await page.waitForTimeout(1500); // let the comparison layer render
  await page.screenshot({ path: "test-results/editor.png" });

  // ZIP, one PDF per guest.
  await page.getByRole("button", { name: "Gerar convites (3)" }).click();
  const dialog = page.getByRole("dialog");
  const zipDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Gerar", exact: true }).click();
  const zipFile = await (await zipDownload).path();
  const zip = await JSZip.loadAsync(readFileSync(zipFile));
  expect(Object.keys(zip.files).sort()).toEqual([
    "Ana Machava.pdf",
    "João Silva.pdf",
    "Maria da Conceição Fernandes Machava Mondlane.pdf",
  ]);
  await expect(dialog.getByText(/Pronto em/)).toBeVisible();

  // One combined PDF.
  await dialog.getByText("Um só PDF com todos").click();
  const pdfDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Gerar de novo" }).click();
  const pdf = await PDFDocument.load(readFileSync(await (await pdfDownload).path()));
  expect(pdf.getPageCount()).toBe(3);

  expect(errors).toEqual([]);
});
