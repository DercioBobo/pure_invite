import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { addElement, goStep } from "./helpers";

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

/** The text of one of the invitation's elements (selects it in the Elementos list). */
async function elementText(page: Page, label: string) {
  await page.getByRole("region", { name: "Elementos" }).getByRole("button", { name: new RegExp(`^${label}`) }).click();
  return page.getByLabel("Texto", { exact: true });
}

/** «Novo evento», step by step. Leaves a step out when its values are not given. */
async function newEvent(
  page: Page,
  e: { type: string; name?: string; date?: string; venue?: string; where?: string; deadline?: string },
  finish = "Criar e escolher o design",
) {
  await expect(page.getByRole("heading", { name: "Que evento é?" })).toBeVisible();
  await page.getByRole("radio", { name: e.type }).click();
  await expect(page.getByRole("heading", { name: "Como se chama, e quando é?" })).toBeVisible();
  if (e.name) await page.getByLabel("Nome do evento").fill(e.name);
  if (e.date) await page.getByLabel("Data e hora").fill(e.date);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Onde é?" })).toBeVisible();
  if (e.venue) await page.getByLabel("Nome do local").fill(e.venue);
  if (e.where) await page.getByLabel("Morada ou link do Google Maps").fill(e.where);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Até quando podem responder?" })).toBeVisible();
  if (e.deadline) await page.getByLabel("Responder até (inclusive)").fill(e.deadline);
  await page.getByRole("button", { name: finish }).click();
}

test("without an account: the event's details stay in the browser and pick the templates", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/eventos/novo");
  await newEvent(page, { type: "Batizado", name: "Batizado do Tomás", venue: "Igreja de Santo António", where: "Av. Julius Nyerere, Maputo" });

  await expect(page).toHaveURL(/\/criar$/);
  await expect(page.getByRole("heading", { name: "Agora, o design do convite" })).toBeVisible();
  await expect(page.getByText("Batizado do Tomás").first()).toBeVisible();
  // The templates for a baptism come first; the others are one tap away.
  const chips = page.getByRole("group", { name: "Tipo de evento" });
  await expect(chips.getByRole("button", { name: "Batizado" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-template]")).toHaveCount(1);
  await page.locator('[data-template="Batizado"]').click();
  await expect(page.locator("[data-page]")).toBeVisible();
  // The template's place is the event's; with no date given, its sample date stays to be changed.
  await expect(await elementText(page, "Onde")).toHaveValue("Igreja de Santo António, Av. Julius Nyerere, Maputo");
  await expect(await elementText(page, "Quando")).toHaveValue("Domingo · 6 de Junho · 10h00");

  // «Local» starts with the place typed in «Novo evento».
  await addElement(page, "Local");
  await expect(page.getByLabel("Local no mapa")).toHaveValue("Igreja de Santo António, Av. Julius Nyerere, Maputo");

  // Still there after a reload.
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator("[data-page]")).toBeVisible();
  await expect(page.locator("[data-project-switcher]")).toHaveAttribute("data-project-switcher", "Batizado do Tomás");
  expect(errors).toEqual([]);
});

test.describe("with an account", () => {
  test.skip(!(E.NEXT_PUBLIC_SUPABASE_URL && E.SUPABASE_SECRET_KEY), "needs SUPABASE_SECRET_KEY in .env.test.local");

  let admin: SupabaseClient;
  const email = `e2e-events-${Date.now()}@example.com`;
  let userId: string;

  test.beforeAll(async () => {
    admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
  });

  test.afterAll(async () => {
    if (!userId) return;
    const { data: events } = await admin.from("events").select("id").eq("owner_id", userId);
    for (const ev of events ?? []) {
      const { data: files } = await admin.storage.from("designs").list(`${userId}/${ev.id}`);
      if (files?.length) await admin.storage.from("designs").remove(files.map((f) => `${userId}/${ev.id}/${f.name}`));
    }
    await admin.auth.admin.deleteUser(userId);
  });

  test("events page, a new event step by step, its page, settings and parts", async ({ page }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Signing in leads to the host's events.
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (error) throw error;
    await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
    await expect(page).toHaveURL(/\/eventos$/);
    await expect(page.getByRole("heading", { name: "Os meus eventos" })).toBeVisible();
    await expect(page.locator("[data-event-card]:visible")).toHaveCount(0);

    await page.getByRole("link", { name: /Novo evento/ }).first().click();
    await newEvent(page, {
      type: "Casamento",
      name: "Casamento da Rita e do Paulo",
      date: "2030-03-13T16:00",
      venue: "Quinta das Acácias",
      where: "https://maps.app.goo.gl/Acacias",
      deadline: "2030-02-28",
    });

    // The event is in the account with everything typed, and the editor asks for the design.
    await expect(page.getByRole("heading", { name: "Agora, o design do convite" })).toBeVisible({ timeout: 20_000 });
    const { data: events } = await admin.from("events").select("*").eq("owner_id", userId);
    expect(events).toHaveLength(1);
    const ev = events![0];
    expect(ev).toMatchObject({ name: "Casamento da Rita e do Paulo", type: "wedding", venue_name: "Quinta das Acácias", map_url: "https://maps.app.goo.gl/Acacias" });
    expect(new Date(ev.starts_at).toISOString()).toBe("2030-03-13T14:00:00.000Z"); // 16:00 in Maputo
    expect(ev.rsvp_deadline).toBeTruthy();
    await expect(page.getByRole("group", { name: "Tipo de evento" }).getByRole("button", { name: "Casamento" })).toHaveAttribute("aria-pressed", "true");

    await page.locator('[data-template="Clássico"]').click();
    await expect(page.locator("[data-page]")).toBeVisible();
    // The template says when and where this event is.
    await expect(await elementText(page, "Quando")).toHaveValue("Quarta-feira, 13 de Março de 2030 · 16h00");
    await expect(await elementText(page, "Onde")).toHaveValue("Quinta das Acácias");
    await expect(page.locator('[data-sync-status="synced"]')).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(async () => (await admin.from("designs").select("event_id").eq("event_id", ev.id)).data?.length, { timeout: 30_000 })
      .toBe(1);

    // Back to the events: a card with the invitation and the details.
    await page.getByRole("link", { name: "Os meus eventos" }).click();
    const card = page.locator('[data-event-card="Casamento da Rita e do Paulo"]:visible');
    await expect(card).toBeVisible();
    await expect(card).toContainText("Casamento");
    await expect(card).toContainText("Quinta das Acácias");
    await expect(card.locator("[data-event-thumb]")).toHaveAttribute("data-event-thumb", "ok", { timeout: 20_000 });
    await expect(card.locator("[data-event-stats]")).toHaveText("Ainda sem convidados");
    await page.screenshot({ path: "test-results/events-home.png", fullPage: true });

    // The event's page.
    await card.click();
    await expect(page.getByRole("heading", { name: "Casamento da Rita e do Paulo" })).toBeVisible();
    await expect(page.locator("[data-event-date]:visible")).toContainText("2030");
    await expect(page.locator("[data-event-date]:visible")).toContainText(/Faltam \d+ dias/);
    await expect(page.locator("[data-event-place]:visible")).toContainText("Quinta das Acácias");
    await expect(page.locator("[data-event-deadline]:visible")).toContainText("Respostas até");
    await expect(page.getByRole("link", { name: "Abrir o convite no editor" }).locator("[data-event-thumb]")).toHaveAttribute("data-event-thumb", "ok", { timeout: 20_000 });
    await page.screenshot({ path: "test-results/event-hub.png", fullPage: true });

    // Settings as a page.
    await page.locator('[data-part="Definições"]:visible').click();
    await expect(page.getByRole("heading", { name: "Definições do evento" })).toBeVisible();
    await expect(page.getByLabel("Local", { exact: true })).toHaveValue("Quinta das Acácias");
    await page.getByLabel("Local", { exact: true }).fill("Quinta Nova");
    await page.getByLabel("Convidados podem trazer acompanhantes").check();
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Guardado" })).toBeVisible();
    await expect.poll(async () => (await admin.from("events").select("venue_name").eq("id", ev.id).single()).data?.venue_name).toBe("Quinta Nova");
    await page.locator("[data-back]:visible").click();
    await expect(page.locator("[data-event-place]:visible")).toContainText("Quinta Nova");

    // Each part opens where it belongs: the guest list in the editor, the answers page.
    await page.locator('[data-part="Convidados"]:visible').click();
    await expect(page.getByRole("navigation", { name: "Passos" }).getByRole("button", { name: "Convidados", exact: true })).toHaveAttribute("aria-current", "step", {
      timeout: 30_000,
    });
    await goStep(page, "Convite");
    await expect(page.locator("[data-page]")).toBeVisible();
    await page.getByRole("link", { name: "Os meus eventos" }).click();
    await page.locator('[data-event-card="Casamento da Rita e do Paulo"]:visible').click();
    await page.locator('[data-part="Respostas"]:visible').click();
    await expect(page).toHaveURL(new RegExp(`/evento/${ev.id}/respostas$`));
    await expect(page.getByText("Ainda não há convidados")).toBeVisible();

    // Deleting the event from its settings.
    await page.locator("[data-back]:visible").click();
    await page.locator('[data-part="Definições"]:visible').click();
    await page.getByRole("button", { name: "Apagar evento" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Apagar evento" }).click();
    await expect(page).toHaveURL(/\/eventos$/, { timeout: 30_000 });
    await expect(page.locator("[data-event-card]:visible")).toHaveCount(0);
    expect((await admin.from("events").select("id").eq("owner_id", userId)).data).toHaveLength(0);

    expect(errors).toEqual([]);
  });
});
