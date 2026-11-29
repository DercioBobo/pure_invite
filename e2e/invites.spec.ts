import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { readFileSync } from "node:fs";
import { goStep, guestCount, pasteGuests, showInvitation, startWithSample } from "./helpers";

test("sample design → field → pasted guests → ZIP and combined PDF", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await startWithSample(page);
  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\nJoão Silva\t7\nMaria da Conceição Fernandes Machava Mondlane\t2\n");
  await guestCount(page, 3);
  await showInvitation(page);
  await page.locator('[data-field="f1"]').click();
  await expect(page.getByLabel("O que escrever")).toHaveValue("Nome");

  // Preview the longest name and check the print of it.
  await page.getByRole("button", { name: "mais longo" }).click();
  await goStep(page, "Enviar");
  await page.getByRole("button", { name: "Verificar a impressão" }).click();
  await expect(page.getByRole("button", { name: "Voltar a editar" })).toBeVisible();
  await page.waitForTimeout(1500); // let the comparison layer render
  await page.screenshot({ path: "test-results/editor.png" });
  await page.getByRole("button", { name: "Voltar a editar" }).click();

  // ZIP, one PDF per guest.
  await page.getByRole("button", { name: "Gerar convites (3)" }).click();
  const dialog = page.getByRole("dialog");
  const zipDownload = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Gerar", exact: true }).click();
  const zip = await JSZip.loadAsync(readFileSync(await (await zipDownload).path()));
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

test("the Excel template downloads and imports with no extra steps", async ({ page }) => {
  await startWithSample(page);
  await goStep(page, "Convidados");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Modelo Excel" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("modelo-convidados.xlsx");

  // Import the same file back: 3 example guests, and the name field picks the "Nome" column.
  await page.getByRole("button", { name: "Importar convidados" }).first().click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("dialog").getByRole("button", { name: /Escolher ficheiro/ }).click();
  await (await chooser).setFiles(await file.path());
  await page.getByRole("dialog").getByRole("button", { name: "Juntar 3 convidados" }).click();
  await guestCount(page, 3);
  await showInvitation(page);
  await page.locator('[data-field="f1"]').click();
  await expect(page.getByLabel("O que escrever")).toHaveValue("Nome");
});
