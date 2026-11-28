import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { deriveToken, inviteSecret, tokenHashHex } from "@/lib/tokens";

/**
 * POST /api/events/:eventId/links/:guestId
 * Replaces one guest's link (e.g. the invite was forwarded to the wrong person):
 * bumps the version, so the old link stops working, and returns the new token.
 * Runs as the signed-in host; row-level security limits it to their own events.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/events/[eventId]/links/[guestId]">) {
  await connection();
  const { eventId, guestId } = await ctx.params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims) return Response.json({ error: "not_signed_in" }, { status: 401 });

  let secret: string;
  try {
    secret = inviteSecret();
  } catch {
    return Response.json({ error: "server_not_configured" }, { status: 500 });
  }

  const { data: inv } = await supabase
    .from("invites")
    .select("id, token_version")
    .eq("event_id", eventId)
    .eq("guest_id", guestId)
    .maybeSingle();
  if (!inv) return Response.json({ error: "invite_not_found" }, { status: 404 });

  const version = inv.token_version + 1;
  const token = deriveToken(secret, inv.id, version);
  const { error } = await supabase
    .from("invites")
    .update({ token_version: version, token_hash: tokenHashHex(token), status: "active", opened_at: null })
    .eq("id", inv.id);
  if (error) return Response.json({ error: "update_failed" }, { status: 500 });

  return Response.json({ token }, { headers: { "Cache-Control": "no-store" } });
}
