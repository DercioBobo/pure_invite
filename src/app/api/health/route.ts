import { connection } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** GET /api/health: confirms the app is configured and can reach Supabase. Returns no secrets. */
export async function GET() {
  await connection(); // always run at request time, never prerendered
  try {
    const { url, key } = supabaseEnv();
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, cache: "no-store" });
    return Response.json({ ok: res.ok, supabase: res.ok ? "reachable" : `error ${res.status}` }, { status: res.ok ? 200 : 502 });
  } catch (e) {
    return Response.json({ ok: false, supabase: (e as Error).message }, { status: 500 });
  }
}
