import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { deriveToken, inviteSecret, tokenHashHex } from "@/lib/tokens";

const PAGE = 1000;

/**
 * POST /api/events/:eventId/links
 * Makes sure every guest of the event has an invite, and returns each guest's
 * personal link token: { tokens: { [guestId]: token } }.
 *
 * Runs as the signed-in host (their session, so row-level security applies): a host
 * can only ever get links for their own events. Tokens are derived from the server
 * secret and never stored; the database keeps only their SHA-256.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/events/[eventId]/links">) {
  await connection();
  const { eventId } = await ctx.params;
  const supabase = await createClient();

  const { data: claims } = await supabase.auth.getClaims();
  if (!claims) return Response.json({ error: "not_signed_in" }, { status: 401 });

  let secret: string;
  try {
    secret = inviteSecret();
  } catch {
    return Response.json({ error: "server_not_configured" }, { status: 500 });
  }

  const { data: event } = await supabase.from("events").select("id").eq("id", eventId).maybeSingle();
  if (!event) return Response.json({ error: "event_not_found" }, { status: 404 });

  // All guests and invites of the event (paged: the API returns at most 1000 rows at a time).
  const guestIds: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("guests").select("id").eq("event_id", eventId).range(from, from + PAGE - 1);
    if (error) return Response.json({ error: "read_failed" }, { status: 500 });
    guestIds.push(...data.map((g) => g.id));
    if (data.length < PAGE) break;
  }
  const invites: { id: string; guest_id: string; token_version: number; status: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("invites")
      .select("id, guest_id, token_version, status")
      .eq("event_id", eventId)
      .range(from, from + PAGE - 1);
    if (error) return Response.json({ error: "read_failed" }, { status: 500 });
    invites.push(...data);
    if (data.length < PAGE) break;
  }

  // Create the missing invites.
  const have = new Set(invites.map((i) => i.guest_id));
  const missing = guestIds
    .filter((g) => !have.has(g))
    .map((guest_id) => {
      const id = crypto.randomUUID();
      return { id, event_id: eventId, guest_id, token_version: 1, token_hash: tokenHashHex(deriveToken(secret, id, 1)) };
    });
  for (let i = 0; i < missing.length; i += 500) {
    const { error } = await supabase.from("invites").insert(missing.slice(i, i + 500));
    if (error) return Response.json({ error: "create_failed" }, { status: 500 });
  }
  invites.push(...missing.map((m) => ({ id: m.id, guest_id: m.guest_id, token_version: 1, status: "active" })));

  const tokens: Record<string, string> = {};
  for (const inv of invites) {
    if (inv.status === "active") tokens[inv.guest_id] = deriveToken(secret, inv.id, inv.token_version);
  }
  return Response.json({ tokens }, { headers: { "Cache-Control": "no-store" } });
}
