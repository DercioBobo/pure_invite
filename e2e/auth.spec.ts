import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { signOut } from "./helpers";

// Reads KEY=value lines from the local env files (test-only secret lives in .env.test.local).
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
const hasAdmin = Boolean(E.NEXT_PUBLIC_SUPABASE_URL && E.SUPABASE_SECRET_KEY);
test.skip(!hasAdmin, "needs SUPABASE_SECRET_KEY in .env.test.local");

let admin: SupabaseClient;
const email = `e2e-${Date.now()}@example.com`;
let userId: string | undefined;

test.beforeAll(async () => {
  admin = createClient(E.NEXT_PUBLIC_SUPABASE_URL, E.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
});

test.afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId); // profile goes with it (on delete cascade)
});

/** A one-time sign-in link, as the email would contain, without sending an email. */
async function magicTokenHash() {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  return data.properties.hashed_token;
}

test("sign in with an email link, stay signed in, sign out", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/criar");
  await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();

  // Opening the link signs in and goes to the host's events.
  await page.goto(`/auth/confirm?token_hash=${await magicTokenHash()}&type=magiclink`);
  await expect(page).toHaveURL(/\/eventos$/);
  await expect(page.getByRole("heading", { name: "Os meus eventos" })).toBeVisible();
  await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();

  // The account got a profile row (created by the database trigger).
  const { data: profile } = await admin.from("profiles").select("id").eq("id", userId!).single();
  expect(profile?.id).toBe(userId);

  // Still signed in after a reload (session kept in cookies, refreshed by the proxy).
  await page.reload();
  await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();

  await signOut(page);
  await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();

  expect(errors).toEqual([]);
});

test("a used or expired link explains what happened", async ({ page }) => {
  const tokenHash = await magicTokenHash();
  await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=magiclink`);
  await expect(page.locator(`[data-account="${email}"]`)).toBeVisible();
  await signOut(page);
  await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();

  await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=magiclink`); // second use
  await expect(page).toHaveURL(/\/entrar\?erro=link/);
  await expect(page.getByText("O link expirou ou já foi usado")).toBeVisible();
});

test("the sign-in form asks Supabase for a link (no real email sent)", async ({ page }) => {
  let requested: { email?: string } | null = null;
  await page.route("**/auth/v1/otp**", async (route) => {
    requested = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto("/entrar");
  // While the page streams in, a hidden copy of the form can briefly exist: wait for the final one.
  await expect(page.getByLabel("Email")).toHaveCount(1);
  await page.getByLabel("Email").fill("maria@example.com");
  await page.getByRole("button", { name: "Enviar link para entrar" }).click();
  await expect(page.getByText("Enviámos um link para maria@example.com")).toBeVisible();
  expect(requested).toMatchObject({ email: "maria@example.com" });

  // A rate-limit answer is explained in Portuguese.
  await page.unroute("**/auth/v1/otp**");
  await page.route("**/auth/v1/otp**", (route) =>
    route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ code: "over_email_send_rate_limit", msg: "rate limit" }) }),
  );
  await page.getByRole("button", { name: "Usar outro email" }).click();
  await page.getByLabel("Email").fill("maria@example.com");
  await page.getByRole("button", { name: "Enviar link para entrar" }).click();
  await expect(page.getByText("Espere um minuto")).toBeVisible();
});
