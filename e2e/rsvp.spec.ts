import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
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
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); // a phone

let admin: SupabaseClient;
let userId: string;
let eventId: string;
const tokens: Record<string, string> = {};
const guestIds: Record<string, string> = {};

const newToken = () => randomBytes(16).toString("base64url").slice(0, 22);
const hash = (t: string) => `\\x${createHash("sha256").update(t).digest("hex")}`;

test.beforeAll(async () => {
  admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u, error } = await admin.auth.admin.createUser({ email: `e2e-rsvp-${Date.now()}@example.com`, email_confirm: true });
  if (error) throw error;
  userId = u.user.id;

  const { data: ev } = await admin
    .from("events")
    .insert({
      owner_id: userId,
      name: "Casamento Ana & João",
      starts_at: "2027-03-14T14:00:00Z",
      venue_name: "Jardim Tunduru",
      venue_address: "Maputo",
      map_url: "https://maps.app.goo.gl/exemplo",
      rsvp_deadline: new Date(Date.now() + 30 * 86400_000).toISOString(),
      settings: { allow_companions: true, max_companions: 2, ask_dietary: true, ask_message: true },
    })
    .select("id")
    .single();
  eventId = ev!.id;

  for (const name of ["Maria da Conceição", "Carlos Mondlane"]) {
    const { data: g } = await admin.from("guests").insert({ event_id: eventId, display_name: name }).select("id").single();
    guestIds[name] = g!.id;
    tokens[name] = newToken();
    await admin.from("invites").insert({ event_id: eventId, guest_id: g!.id, token_hash: hash(tokens[name]) });
  }
});

test.afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId); // event, guests, invites, answers go with it
});

const rsvpOf = async (name: string) =>
  (await admin.from("rsvps").select("response, companions, dietary, message, source").eq("guest_id", guestIds[name]).maybeSingle()).data;
const openedAt = async (name: string) =>
  (await admin.from("invites").select("opened_at").eq("guest_id", guestIds[name]).single()).data!.opened_at;

test("a link preview (no JavaScript) does not count as opened", async ({ request }) => {
  const res = await request.get(`/r/${tokens["Carlos Mondlane"]}`);
  expect(res.ok()).toBe(true);
  expect(await res.text()).toContain("Carlos Mondlane");
  await new Promise((r) => setTimeout(r, 1500));
  expect(await openedAt("Carlos Mondlane")).toBeNull();
});

test("a guest answers on a phone, adds it to the calendar, and changes the answer", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`/r/${tokens["Maria da Conceição"]}`);
  await expect(page.locator("[data-guest-name]")).toHaveText("Maria da Conceição");
  await expect(page.getByText("Casamento Ana & João")).toBeVisible();
  await expect(page.getByText(/Domingo, 14 de março de 2027/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver no mapa" })).toHaveAttribute("href", "https://maps.app.goo.gl/exemplo");

  // A real visit counts as opened.
  await expect.poll(() => openedAt("Maria da Conceição"), { timeout: 10_000 }).not.toBeNull();

  // Answer: attending with 2 companions, a dietary note and a message.
  await page.getByText("Vou", { exact: true }).click();
  await page.getByRole("button", { name: "Mais um acompanhante" }).click();
  await page.getByRole("button", { name: "Mais um acompanhante" }).click();
  await expect(page.getByRole("button", { name: "Mais um acompanhante" })).toBeDisabled(); // max 2
  await page.getByLabel("Alguma restrição alimentar?").fill("vegetariana");
  await page.getByLabel(/Uma mensagem para os anfitriões/).fill("Parabéns aos noivos!");
  await page.screenshot({ path: "test-results/rsvp-form.png", fullPage: true });
  await page.getByRole("button", { name: "Enviar resposta" }).click();

  await expect(page.getByText("Obrigado, Maria!")).toBeVisible();
  await expect(page.locator("[data-answer]")).toHaveText("Vou, com 2 acompanhantes");
  await page.screenshot({ path: "test-results/rsvp-done.png", fullPage: true });
  expect(await rsvpOf("Maria da Conceição")).toMatchObject({
    response: "yes",
    companions: 2,
    dietary: "vegetariana",
    message: "Parabéns aos noivos!",
    source: "guest",
  });

  // Add to calendar: an .ics file for the event.
  const ics = await page.request.get(`/r/${tokens["Maria da Conceição"]}/calendario`);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  const body = await ics.text();
  expect(body).toContain("SUMMARY:Casamento Ana & João");
  expect(body).toContain("DTSTART:20270314T140000Z");
  expect(body).toContain("LOCATION:Jardim Tunduru\\, Maputo");

  // The answer is remembered and can be changed.
  await page.reload();
  await expect(page.locator("[data-answer]")).toHaveText("Vou, com 2 acompanhantes");
  await page.getByRole("button", { name: "Mudar resposta" }).click();
  await page.getByText("Não vou", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Mais um acompanhante" })).toHaveCount(0);
  await page.getByRole("button", { name: "Guardar alteração" }).click();
  await expect(page.locator("[data-answer]")).toHaveText("Não vou");
  expect(await rsvpOf("Maria da Conceição")).toMatchObject({ response: "no", companions: 0 });

  expect(errors).toEqual([]);
});

test("after the deadline the answer is shown but can no longer change", async ({ page }) => {
  await admin.from("events").update({ rsvp_deadline: new Date(Date.now() - 86400_000).toISOString() }).eq("id", eventId);
  await page.goto(`/r/${tokens["Maria da Conceição"]}`);
  await expect(page.locator("[data-rsvp-closed]")).toBeVisible();
  await expect(page.getByText("As respostas fecharam")).toBeVisible();
  await expect(page.getByText("Não vou")).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar resposta" })).toHaveCount(0);
});

test("a revoked link shows nothing about the event", async ({ page }) => {
  await admin.from("invites").update({ status: "revoked" }).eq("guest_id", guestIds["Carlos Mondlane"]);
  await page.goto(`/r/${tokens["Carlos Mondlane"]}`);
  await expect(page.getByText("Este convite não é válido")).toBeVisible();
  await expect(page.getByText("Carlos Mondlane")).toHaveCount(0);
});
