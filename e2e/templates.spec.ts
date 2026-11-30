import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { openSection } from "./helpers";

function env(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of [".env.local", ".env.test.local"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (m) out[m[1]] = m[2];
    }
  }
  return out;
}
const E = env();

test("start from a standard template, then switch to another", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/criar");
  const gallery = page.locator("[data-template-gallery]");
  await expect(gallery.locator("[data-template]")).toHaveCount(7);
  await expect(gallery.locator("canvas").first()).toBeVisible();
  await page.waitForTimeout(800); // let the thumbnails draw
  await gallery.screenshot({ path: "test-results/templates-gallery.png" });

  // Filter by type of event.
  await page.getByRole("group", { name: "Tipo de evento" }).getByRole("button", { name: "Batizado" }).click();
  await expect(gallery.locator("[data-template]")).toHaveCount(1);
  await page.getByRole("group", { name: "Tipo de evento" }).getByRole("button", { name: "Todos" }).click();

  await page.getByRole("button", { name: "Usar o modelo Botânico" }).click();
  await expect(page.locator("[data-page]")).toBeVisible();
  await expect(page.getByRole("region", { name: "Design" })).toContainText("Botânico.pdf");

  // Every text of the template is an element: the names, the date, the place…
  await expect(page.locator("[data-field]")).toHaveCount(7);
  const couple = page.locator('[data-field][data-shows="Ana & João"]');
  await couple.click();
  await page.getByRole("textbox", { name: "Texto", exact: true }).fill("Rita & Paulo");
  await expect(page.locator('[data-field][data-shows="Rita & Paulo"]')).toBeVisible();
  await openSection(page, "Fonte");
  await page.getByRole("radio", { name: "Pinyon Script" }).click();
  // With an element selected and the long font list open, the page itself never scrolls.
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && window.scrollY === 0);
  expect(fits).toBe(true);
  await page.screenshot({ path: "test-results/templates-editing.png" });
  await page.keyboard.press("Escape");

  // Switch design from the editor; landscape changes the page shape.
  await page.locator("[data-open-templates]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Usar o modelo Save the date" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Design" })).toContainText("Save the date.pdf");
  // The new template's texts replace the old ones.
  await expect(page.locator("[data-field]")).toHaveCount(7);
  await expect(page.locator('[data-field][data-shows="Rita & Paulo"]')).toHaveCount(0);
  const box = (await page.locator("[data-page]").boundingBox())!;
  expect(box.width).toBeGreaterThan(box.height);
  expect(errors).toEqual([]);
});

test.describe("admin", () => {
  test.skip(!(E.NEXT_PUBLIC_SUPABASE_URL && E.SUPABASE_SECRET_KEY), "needs SUPABASE_SECRET_KEY in .env.test.local");
  test.describe.configure({ mode: "serial" });

  let admin: SupabaseClient;
  const users: string[] = [];
  const name = `Floral e2e ${Date.now()}`;

  test.beforeAll(async () => {
    admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const probe = await admin.from("templates").select("id").limit(1);
    test.skip(!!probe.error, "the templates migration (20261130090000_templates.sql) is not applied to the database yet");
  });

  test.afterAll(async () => {
    if (!admin) return;
    const { data } = await admin.from("templates").select("id, storage_path, thumb_path").like("name", "Floral e2e %");
    for (const t of data ?? []) {
      await admin.storage.from("templates").remove([t.storage_path, t.thumb_path].filter(Boolean));
      await admin.from("templates").delete().eq("id", t.id);
    }
    for (const id of users) await admin.auth.admin.deleteUser(id);
  });

  async function signIn(page: import("@playwright/test").Page, makeAdmin: boolean) {
    const email = `e2e-tpl-${makeAdmin ? "admin" : "host"}-${Date.now()}@example.com`;
    const { data: u, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    users.push(u.user.id);
    if (makeAdmin) await admin.from("admins").insert({ user_id: u.user.id });
    const { data, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError) throw linkError;
    await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
    await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();
  }

  test("an admin adds a template and visitors can start from it", async ({ page, browser }) => {
    await signIn(page, true);
    await page.locator("[data-account]").click();
    await page.getByRole("menuitem", { name: "Administração: modelos" }).click();
    await expect(page.getByRole("heading", { name: "Modelos" })).toBeVisible();

    // Any PNG will do: a picture of the page itself.
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: 420, height: 595 } });
    await page.locator("[data-template-file]").setInputFiles({ name: "floral-rosa.png", mimeType: "image/png", buffer: png });
    await expect(page.locator("[data-upload-preview]")).toBeVisible();
    await expect(page.getByLabel("Nome")).toHaveValue("floral rosa");
    await page.getByLabel("Nome").fill(name);
    await page.getByRole("combobox", { name: "Tipo de evento" }).selectOption("aniversario");
    await page.getByRole("button", { name: "Juntar modelo" }).click();
    const row = page.locator(`[data-admin-template="${name}"]`);
    await expect(row.locator("[data-admin-template-status]")).toHaveText("Publicado");
    await expect(row).toContainText("Aniversário · Imagem");
    await page.screenshot({ path: "test-results/templates-admin.png", fullPage: true });

    // A visitor without an account sees it among the templates and opens it.
    const visitor = await browser.newPage();
    await visitor.goto("/criar");
    await visitor.getByRole("button", { name: `Usar o modelo ${name}` }).click();
    await expect(visitor.getByRole("region", { name: "Design" })).toContainText(`${name}.png`);

    // Hidden again: drafts are not offered.
    await row.getByRole("button", { name: `Esconder ${name}` }).click();
    await expect(row.locator("[data-admin-template-status]")).toHaveText("Rascunho");
    const later = await browser.newPage();
    await later.goto("/criar");
    await expect(later.locator("[data-template]")).toHaveCount(7);
    await expect(later.locator(`[data-template="${name}"]`)).toHaveCount(0);

    // Deleted.
    await row.getByRole("button", { name: `Apagar ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Apagar" }).click();
    await expect(row).toHaveCount(0);
  });

  test("other accounts cannot open the admin area", async ({ page }) => {
    await signIn(page, false);
    await page.locator("[data-account]").click();
    await expect(page.getByRole("menuitem", { name: "Administração: modelos" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto("/admin/modelos");
    await expect(page.locator("[data-admin-denied]")).toContainText("Área da equipa");
  });
});
