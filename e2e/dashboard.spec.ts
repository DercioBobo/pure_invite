import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import * as XLSX from "xlsx";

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
let asGuest: SupabaseClient;
const owner = { email: `e2e-dash-${Date.now()}@example.com`, id: "" };
const stranger = { email: `e2e-dash-other-${Date.now()}@example.com`, id: "" };
let eventId: string;
const ids: Record<string, string> = {};
let tokens: Record<string, string> = {};

const GUESTS = [
  { name: "Ana Machava", data: { Nome: "Ana Machava", Mesa: "4", Telefone: "84 123 4567" } },
  { name: "João Silva", data: { Nome: "João Silva", Mesa: "7", Telefone: "" } },
  { name: "Marta Conceição", data: { Nome: "Marta Conceição", Mesa: "2", Telefone: "" } },
  { name: "Carlos Mondlane", data: { Nome: "Carlos Mondlane", Mesa: "4", Telefone: "" } },
];

test.beforeAll(async () => {
  admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  asGuest = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  for (const u of [owner, stranger]) {
    const { data, error } = await admin.auth.admin.createUser({ email: u.email, email_confirm: true });
    if (error) throw error;
    u.id = data.user.id;
  }
  const { data: ev } = await admin
    .from("events")
    .insert({
      owner_id: owner.id,
      name: "Casamento Ana & João",
      starts_at: "2027-03-13T14:00:00Z",
      guest_columns: ["Nome", "Mesa", "Telefone"],
      settings: { allow_companions: true, max_companions: 2, ask_dietary: false, ask_message: true },
    })
    .select("id")
    .single();
  eventId = ev!.id;
  for (const [i, g] of GUESTS.entries()) {
    const { data } = await admin.from("guests").insert({ event_id: eventId, display_name: g.name, data: g.data, sort_order: i }).select("id").single();
    ids[g.name] = data!.id;
  }
});

test.afterAll(async () => {
  for (const u of [owner, stranger]) if (u.id) await admin.auth.admin.deleteUser(u.id);
});

async function signIn(page: Page, email: string) {
  const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=magiclink`);
  await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();
}

const people = (page: Page, n: number) => expect(page.locator(`[data-people="${n}"]`)).toBeVisible({ timeout: 15_000 });
const answerOf = (page: Page, name: string) => page.locator(`[data-guest-row="${name}"] [data-answer]`);

test("live answers, filters, manual answer, links, WhatsApp and Excel export", async ({ page, context }) => {
  test.setTimeout(150_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await signIn(page, owner.email);
  // Create the invites the way generating does, and answer as three guests.
  const res = await page.request.post(`/api/events/${eventId}/links`);
  tokens = (await res.json()).tokens;
  const t = (name: string) => tokens[ids[name]];
  await asGuest.rpc("submit_rsvp", { p_token: t("Ana Machava"), p_response: "yes", p_companions: 2, p_message: "=1+1 parabéns" });
  await asGuest.rpc("submit_rsvp", { p_token: t("João Silva"), p_response: "no" });
  await asGuest.rpc("submit_rsvp", { p_token: t("Marta Conceição"), p_response: "maybe" });

  await page.goto(`/evento/${eventId}/respostas`);
  await expect(page.getByRole("heading", { name: "Casamento Ana & João" })).toBeVisible();
  await people(page, 3);
  await expect(page.getByText("3 de 4 convites responderam")).toBeVisible();
  await expect(page.getByText("Ao vivo")).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });

  // A guest answers while the host is looking: the page updates by itself.
  await asGuest.rpc("submit_rsvp", { p_token: t("Carlos Mondlane"), p_response: "yes" });
  await people(page, 4);
  await expect(answerOf(page, "Carlos Mondlane")).toHaveText("Vem");

  // Filters and search.
  await page.locator('[data-filter="yes"]').click();
  await expect(page.locator("[data-guest-row]")).toHaveCount(2);
  await page.locator('[data-filter="none"]').click();
  await expect(page.getByText("Nenhum convidado neste filtro.")).toBeVisible();
  await page.locator('[data-filter="all"]').click();
  await page.getByPlaceholder("Procurar convidado").fill("conceicao");
  await expect(page.locator("[data-guest-row]")).toHaveCount(1);

  // The host records Marta's answer after a phone call.
  await page.getByRole("button", { name: "Ações para Marta Conceição" }).click();
  await page.getByRole("menuitem", { name: "Vem", exact: true }).click();
  await expect(answerOf(page, "Marta Conceição")).toContainText("(anfitrião)");
  await people(page, 5);
  const { data: marta } = await admin.from("rsvps").select("response, source").eq("guest_id", ids["Marta Conceição"]).single();
  expect(marta).toEqual({ response: "yes", source: "host" });
  await page.getByPlaceholder("Procurar convidado").fill("");

  // Copy link, and WhatsApp with the phone number from the list.
  await page.getByRole("button", { name: "Ações para Ana Machava" }).click();
  await page.getByRole("menuitem", { name: "Copiar link" }).click();
  await expect(page.getByText("Link copiado.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/r/${t("Ana Machava")}$`));

  await page.getByRole("button", { name: "Ações para Ana Machava" }).click();
  const popup = page.waitForEvent("popup");
  await page.getByRole("menuitem", { name: "Enviar por WhatsApp" }).click();
  const wa = await popup;
  expect(wa.url()).toMatch(/^https:\/\/(api\.whatsapp\.com\/send\/?\?phone=|wa\.me\/)258841234567/);
  await wa.close();

  // Replace Carlos's link: the old one stops working, the new one works.
  const oldToken = t("Carlos Mondlane");
  await page.getByRole("button", { name: "Ações para Carlos Mondlane" }).click();
  await page.getByRole("menuitem", { name: "Substituir link" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Substituir link" }).click();
  await expect(page.getByText(/Link novo criado e copiado/)).toBeVisible();
  const newToken = (await page.evaluate(() => navigator.clipboard.readText())).split("/r/")[1];
  expect(newToken).not.toBe(oldToken);
  expect((await asGuest.rpc("invite_by_token", { p_token: oldToken })).data).toBeNull();
  expect((await asGuest.rpc("invite_by_token", { p_token: newToken })).data?.guest?.name).toBe("Carlos Mondlane");

  // Export to Excel.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar Excel" }).click();
  const wb = XLSX.read(readFileSync(await (await download).path()), { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(wb.Sheets[wb.SheetNames[0]]);
  expect(rows).toHaveLength(4);
  const ana = rows.find((r) => r.Convidado === "Ana Machava")!;
  expect(ana).toMatchObject({ Mesa: "4", Resposta: "Vem", Acompanhantes: 2, "Total de pessoas": 3, Mensagem: "'=1+1 parabéns" });
  expect(rows.find((r) => r.Convidado === "João Silva")!.Resposta).toBe("Não vem");

  expect(errors).toEqual([]);
});

test("another account cannot see the event's answers", async ({ page }) => {
  await signIn(page, stranger.email);
  await page.goto(`/evento/${eventId}/respostas`);
  await expect(page.getByText("Evento não encontrado")).toBeVisible();
  await expect(page.getByText("Ana Machava")).toHaveCount(0);
});
