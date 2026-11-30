// Gives an account access to the admin area (managing templates), or takes it away.
//
//   npm run admin -- someone@example.com          make admin
//   npm run admin -- someone@example.com --remove  remove
//
// The account must exist (sign in once first). Uses SUPABASE_SECRET_KEY from .env.test.local
// (or .env.local): only the service role can change public.admins.
import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";

const env = {};
for (const file of [".env.local", ".env.test.local"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2];
  }
}

const email = process.argv[2]?.trim().toLowerCase();
const remove = process.argv.includes("--remove");
if (!email || !email.includes("@")) {
  console.error("Use: npm run admin -- email@exemplo.com [--remove]");
  process.exit(1);
}
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
  console.error("Falta NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SECRET_KEY em .env.local / .env.test.local.");
  process.exit(1);
}

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Find the account by email (pages of 1000).
let user = null;
for (let page = 1; !user; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  user = data.users.find((u) => u.email?.toLowerCase() === email) ?? null;
  if (data.users.length < 1000) break;
}
if (!user) {
  console.error(`Não há conta com ${email}. Entre uma vez na aplicação e tente de novo.`);
  process.exit(1);
}

const { error } = remove
  ? await admin.from("admins").delete().eq("user_id", user.id)
  : await admin.from("admins").upsert({ user_id: user.id });
if (error) {
  console.error(error.message);
  process.exit(1);
}
console.log(remove ? `${email} já não é administrador.` : `${email} é administrador: menu da conta → Administração: modelos.`);
