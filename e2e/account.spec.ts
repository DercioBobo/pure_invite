import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import jsQR from "jsqr";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { existsSync, readFileSync } from "node:fs";
import { addElement, addOption, goStep, guestCount as expectGuestCount, pasteGuests } from "./helpers";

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
const email = `e2e-account-${Date.now()}@example.com`;
let userId: string;

test.beforeAll(async () => {
  admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
});

test.afterAll(async () => {
  if (!userId) return;
  // Design files are not removed by the database cascade; delete them first.
  const { data: events } = await admin.from("events").select("id").eq("owner_id", userId);
  for (const ev of events ?? []) {
    const { data: files } = await admin.storage.from("designs").list(`${userId}/${ev.id}`);
    if (files?.length) await admin.storage.from("designs").remove(files.map((f) => `${userId}/${ev.id}/${f.name}`));
  }
  await admin.auth.admin.deleteUser(userId); // events, guests, invites… go with it
});

async function signIn(page: Page) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
  await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();
}

/** Links (URIs) tappable on page 1 of a PDF. */
async function pdfLinks(bytes: Uint8Array): Promise<string[]> {
  const page = (await PDFDocument.load(bytes)).getPage(0);
  const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  return (annots?.asArray() ?? []).map((ref) =>
    page.doc.context.lookup(ref, PDFDict).lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString).decodeText(),
  );
}

test("save to account, QR links on every invite, guest page, sync and reopen", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await signIn(page);
  await page.getByRole("button", { name: "Usar convite de exemplo" }).click();
  const sheet = page.locator("[data-page]");
  const box = (await sheet.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.41);

  await pasteGuests(page, "Nome\tMesa\nAna Machava\t4\nJoão Silva\t7\nMaria da Conceição\t2\n");
  await expectGuestCount(page, 3);

  await goStep(page, "Convite");
  // No personal links before the account: no QR code or Link to add yet.
  await expect(await addOption(page, "QR code")).toBeDisabled();
  await expect(await addOption(page, "Link")).toBeDisabled();

  // Save to the account.
  await page.getByRole("button", { name: "Guardar na conta" }).click();
  await expect(page.locator('[data-sync-status="synced"]')).toBeVisible({ timeout: 30_000 });
  await goStep(page, "Convite");
  await expect(await addOption(page, "Link")).toBeEnabled(); // now each guest has a link
  await addElement(page, "QR code");
  await expect(page.locator("[data-qr]")).toHaveCount(1);

  const { data: events } = await admin.from("events").select("id, name").eq("owner_id", userId);
  expect(events).toHaveLength(1);
  const eventId = events![0].id;
  const { count: guestCount } = await admin.from("guests").select("id", { count: "exact", head: true }).eq("event_id", eventId);
  expect(guestCount).toBe(3);
  // The QR code added after saving reaches the account too.
  await expect
    .poll(async () => {
      const { data } = await admin.from("designs").select("fields").eq("event_id", eventId).single();
      return (data!.fields as { kind: string }[]).map((f) => f.kind).sort();
    }, { timeout: 30_000 })
    .toEqual(["qr", "text"]);
  await expect(page.locator('[data-sync-status="synced"]')).toBeVisible({ timeout: 30_000 });
  const { data: design } = await admin.from("designs").select("storage_path, fields").eq("event_id", eventId).single();
  expect(design!.storage_path).toBeTruthy();
  const { data: files } = await admin.storage.from("designs").list(`${userId}/${eventId}`);
  expect(files?.map((f) => f.name)).toEqual(["design.pdf"]);

  // Generate: every PDF gets its own working link.
  await goStep(page, "Enviar");
  await page.getByRole("button", { name: "Gerar convites (3)" }).click();
  const dialog = page.getByRole("dialog");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Gerar", exact: true }).click();
  const zip = await JSZip.loadAsync(readFileSync(await (await download).path()));
  const links: Record<string, string> = {};
  for (const name of Object.keys(zip.files)) {
    const uris = await pdfLinks(await zip.files[name].async("uint8array"));
    expect(uris).toHaveLength(1);
    expect(uris[0]).toMatch(/^http:\/\/localhost:3100\/r\/[0-9A-Za-z]{22}$/);
    links[name] = uris[0];
  }
  expect(new Set(Object.values(links)).size).toBe(3);
  await page.keyboard.press("Escape");

  const { count: inviteCount } = await admin.from("invites").select("id", { count: "exact", head: true }).eq("event_id", eventId);
  expect(inviteCount).toBe(3);

  // The QR code printed in the PDF decodes to the previewed guest's link.
  await page.getByRole("button", { name: "Verificar a impressão" }).click();
  // The check renders in the background: read the code once it is drawn.
  await expect
    .poll(
      async () => {
        const pixels = await page.locator("[data-output]").evaluate((c: HTMLCanvasElement) => {
          const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
          return { data: Array.from(d.data), width: d.width, height: d.height };
        });
        return jsQR(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)?.data;
      },
      { timeout: 20_000 },
    )
    .toBe(links["Ana Machava.pdf"]);
  await page.keyboard.press("Escape");

  // The link opens the guest's personal page.
  const guestPage = await page.context().newPage();
  await guestPage.goto(links["João Silva.pdf"]);
  await expect(guestPage.locator("[data-guest-name]")).toHaveText("João Silva");
  await guestPage.goto("/r/0000000000000000000000");
  await expect(guestPage.getByText("Este convite não é válido")).toBeVisible();
  await guestPage.close();

  // Edits sync: remove a guest in the editor, the account follows.
  await goStep(page, "Convidados");
  await page.getByRole("button", { name: "Remover Maria da Conceição", includeHidden: true }).click({ force: true });
  await expect(async () => {
    const { count } = await admin.from("guests").select("id", { count: "exact", head: true }).eq("event_id", eventId);
    expect(count).toBe(2);
  }).toPass({ timeout: 20_000 });
  // Ana's link still works after the edit (stable guest ids).
  const asGuest = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { data: still } = await asGuest.rpc("invite_by_token", { p_token: links["Ana Machava.pdf"].split("/r/")[1] });
  expect(still?.guest?.name).toBe("Ana Machava");

  // Start over in this browser, then reopen the event from the account.
  await goStep(page, "Convite");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Começar de novo" }).click();
  await expect(page.getByText("Arraste para aqui o seu convite")).toBeVisible();
  await page.getByRole("button", { name: "Abrir evento da conta" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Convite 1/ }).click();
  await expect(page.locator("[data-page]")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-qr]")).toHaveCount(1);
  await goStep(page, "Convidados");
  await expectGuestCount(page, 2);
  await expect(page.locator('[data-sync-status="synced"]')).toBeVisible();

  // «Local» takes the venue from the event's settings.
  await goStep(page, "Convite");
  await addElement(page, "Local");
  await expect(page.getByLabel("Local no mapa")).toHaveValue("");
  await goStep(page, "Enviar");
  await page.getByRole("button", { name: /Data, local e opções de resposta/ }).click();
  const details = page.getByRole("dialog");
  await details.getByLabel("Link do mapa (Google Maps ou OpenStreetMap)").fill("https://maps.app.goo.gl/Tunduru");
  await details.getByRole("button", { name: "Guardar" }).click();
  await expect(details).toHaveCount(0);
  await goStep(page, "Convite");
  await page.getByRole("region", { name: "Elementos" }).getByRole("button", { name: /^Local/ }).click();
  await expect(page.getByLabel("Local no mapa")).toHaveValue("https://maps.app.goo.gl/Tunduru"); // the empty one filled in
  await expect(page.getByText("É o local das definições do evento.")).toBeVisible();
  await addElement(page, "Local");
  await expect(page.getByLabel("Local no mapa")).toHaveValue("https://maps.app.goo.gl/Tunduru"); // a new one starts with it

  expect(errors).toEqual([]);
});
