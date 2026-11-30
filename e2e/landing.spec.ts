import { expect, test } from "@playwright/test";
import { startWithSample } from "./helpers";

test("the front page explains the idea and leads to the editor", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Um design, todos os nomes." })).toBeVisible();

  // The name on the top invitation changes (same design, different guests).
  const topName = page.locator("[data-hero-name]").last();
  const first = await topName.textContent();
  await expect(topName).not.toHaveText(first!, { timeout: 6000 });
  await page.screenshot({ path: "test-results/landing-desktop.png", fullPage: true });

  // Questions open and close.
  await page.getByText("Os convidados precisam de instalar alguma coisa?").click();
  await expect(page.getByText(/Sem conta e sem app\./).first()).toBeVisible();

  // «Criar convites» starts with the event (every step can be skipped), then the editor.
  await page.getByRole("link", { name: "Criar convites" }).first().click();
  await expect(page).toHaveURL(/\/eventos\/novo$/);
  await expect(page.getByRole("heading", { name: "Que evento é?" })).toBeVisible();
  await page.getByRole("button", { name: "Saltar tudo e ir para o design" }).click();
  await expect(page).toHaveURL(/\/criar$/);
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();

  expect(errors).toEqual([]);
});

test("returning visitors see 'Continuar o meu convite'", async ({ page }) => {
  await startWithSample(page);
  await page.waitForTimeout(1500); // autosave
  await page.goto("/");
  await expect(page.locator("[data-resume]")).toBeVisible();
  await page.locator("[data-resume]").click();
  await expect(page.locator("[data-page]")).toBeVisible();
});

test("the front page fits a phone screen", async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await phone.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: "test-results/landing-phone.png", fullPage: true });
  await phone.close();
});
