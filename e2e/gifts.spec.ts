import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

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
test.skip(!(E.NEXT_PUBLIC_SUPABASE_URL && E.SUPABASE_SECRET_KEY), "needs SUPABASE_SECRET_KEY in .env.test.local");
test.describe.configure({ mode: "serial" });

let admin: SupabaseClient;
let userId: string;
let eventId: string;
const email = `e2e-gifts-${Date.now()}@example.com`;
const tokens: Record<string, string> = {};

const newToken = () => randomBytes(16).toString("base64url").slice(0, 22);
const hash = (t: string) => `\\x${createHash("sha256").update(t).digest("hex")}`;

test.beforeAll(async () => {
  admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const probe = await admin.from("gifts").select("id").limit(1);
  test.skip(!!probe.error, "the gift list migration (20261129230000_gift_list.sql) is not applied to the database yet");

  const { data: u, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  userId = u.user.id;
  const { data: ev } = await admin.from("events").insert({ owner_id: userId, name: "Casamento Ana & João" }).select("id").single();
  eventId = ev!.id;
  for (const name of ["Maria", "Carlos"]) {
    const { data: g } = await admin.from("guests").insert({ event_id: eventId, display_name: name }).select("id").single();
    tokens[name] = newToken();
    await admin.from("invites").insert({ event_id: eventId, guest_id: g!.id, token_hash: hash(tokens[name]) });
  }
  await admin.from("gifts").insert([
    { event_id: eventId, name: "Frigorífico", quantity: 1, sort_order: 0, note: "Branco, se possível" },
    { event_id: eventId, name: "Jogo de pratos", quantity: 12, sort_order: 1 },
    { event_id: eventId, name: "Lua de mel", quantity: null, sort_order: 2 },
  ]);
});

test.afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

const card = (page: Page, name: string) => page.locator(`[data-gift="${name}"]`);

test.describe("guests", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("a guest chooses gifts; another sees them taken but not by whom", async ({ page }) => {
    // From the invite page to the list.
    await page.goto(`/r/${tokens.Maria}`);
    await page.locator("[data-gifts-link]").click();
    await expect(page.getByRole("heading", { name: "Lista de presentes" })).toBeVisible();
    await expect(card(page, "Frigorífico")).toContainText("Branco, se possível");

    // One of a kind.
    await card(page, "Frigorífico").getByRole("button", { name: "Vou oferecer" }).click();
    await expect(card(page, "Frigorífico")).toHaveAttribute("data-gift-mine", "1");
    await expect(page.locator("[data-my-gifts]")).toContainText("Frigorífico");

    // Several: says how many.
    const plates = card(page, "Jogo de pratos");
    await expect(plates.locator("[data-gift-status]")).toHaveText("Pedem-se 12");
    for (let i = 0; i < 7; i++) await plates.getByRole("button", { name: "Mais um" }).click();
    await expect(plates.locator("[data-gift-count]")).toHaveText("8");
    await plates.getByRole("button", { name: "Vou oferecer" }).click();
    await expect(plates.locator("[data-gift-status]")).toContainText("Faltam 4 de 12");
    await expect(page.locator("[data-my-gifts]")).toContainText("8 × Jogo de pratos");

    // No limit.
    await card(page, "Lua de mel").getByRole("button", { name: "Vou oferecer" }).click();
    await expect(card(page, "Lua de mel").locator("[data-gift-status]")).toHaveText("1 pessoa oferece");
    await page.screenshot({ path: "test-results/gifts-guest.png", fullPage: true });

    // Carlos: the fridge is taken, only 4 plates left, and he can also give to the honeymoon.
    await page.goto(`/r/${tokens.Carlos}/presentes`);
    await expect(card(page, "Frigorífico").locator("[data-gift-status]")).toHaveText("Já escolhido");
    await expect(card(page, "Frigorífico").getByRole("button")).toHaveCount(0);
    expect(await page.content()).not.toContain("Maria");
    const his = card(page, "Jogo de pratos");
    for (let i = 0; i < 3; i++) await his.getByRole("button", { name: "Mais um" }).click();
    await expect(his.locator("[data-gift-count]")).toHaveText("4");
    await expect(his.getByRole("button", { name: "Mais um" })).toBeDisabled(); // never past what is left
    await his.getByRole("button", { name: "Vou oferecer" }).click();
    await expect(his.locator("[data-gift-status]")).toContainText("Completo: 12 de 12");
    await card(page, "Lua de mel").getByRole("button", { name: "Também quero oferecer" }).click();
    await expect(card(page, "Lua de mel").locator("[data-gift-status]")).toHaveText("2 pessoas oferecem");

    // Maria gives up the fridge: it is free again for Carlos.
    await page.goto(`/r/${tokens.Maria}/presentes`);
    await card(page, "Frigorífico").getByRole("button", { name: "Já não vou oferecer" }).click();
    await expect(card(page, "Frigorífico")).toHaveAttribute("data-gift-mine", "0");
    await page.goto(`/r/${tokens.Carlos}/presentes`);
    await expect(card(page, "Frigorífico").getByRole("button", { name: "Vou oferecer" })).toBeVisible();
  });
});

test("the host makes the list and sees who gives what", async ({ page }) => {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
  await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();
  await page.goto(`/evento/${eventId}/presentes`);

  const plates = page.locator('[data-host-gift="Jogo de pratos"]');
  await expect(plates.locator("[data-host-gift-status]")).toHaveText("12 de 12 · completo");
  await expect(plates.locator('[data-pick="Maria"]')).toHaveText("Maria · 8");
  await expect(plates.locator('[data-pick="Carlos"]')).toHaveText("Carlos · 4");

  // A new gift, wanted 6 times.
  await page.getByLabel("Presente", { exact: true }).fill("Copos de cristal");
  await page.getByRole("group", { name: "Quantos" }).getByRole("button", { name: /Vários/ }).click();
  await page.getByLabel("Quantos se pedem").fill("6");
  await page.getByRole("button", { name: "Juntar à lista" }).click();
  await expect(page.locator('[data-host-gift="Copos de cristal"] [data-host-gift-status]')).toHaveText("0 de 6");

  // Cannot ask for fewer than already chosen.
  await plates.getByRole("button", { name: "Mudar Jogo de pratos" }).click();
  await page.getByLabel("Quantos se pedem").fill("10");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText("Já foram escolhidos 12: não pode pedir menos.");
  await page.getByRole("button", { name: "Cancelar" }).click();

  // Free a pick (e.g. changed by phone).
  await plates.getByRole("button", { name: "Tirar a escolha de Carlos" }).click();
  await expect(plates.locator("[data-host-gift-status]")).toHaveText("8 de 12");
  await page.screenshot({ path: "test-results/gifts-host.png", fullPage: true });
});
