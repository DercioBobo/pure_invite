import { createHash } from "node:crypto";
import { connection, type NextRequest } from "next/server";
import { buildIcs } from "@/lib/ics";
import type { InviteView } from "@/lib/rsvp";
import { createClient } from "@/lib/supabase/server";

/** GET /r/:token/calendario: the event as an .ics file ("Adicionar ao calendário"). */
export async function GET(request: NextRequest, ctx: RouteContext<"/r/[token]/calendario">) {
  await connection();
  const { token } = await ctx.params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("invite_by_token", { p_token: token });
  const invite = data as unknown as InviteView | null;
  const startsAt = invite?.event.starts_at;
  if (!invite || !startsAt) return new Response("Convite sem data.", { status: 404 });

  const { event } = invite;
  const page = `${request.nextUrl.origin}/r/${token}`;
  const ics = buildIcs({
    // Stable per invite, without putting the link itself in the calendar id.
    uid: `${createHash("sha256").update(token).digest("hex").slice(0, 24)}@pureinvite`,
    title: event.name,
    start: new Date(startsAt),
    location: [event.venue_name, event.venue_address].filter(Boolean).join(", ") || undefined,
    description: [event.map_url ? `Mapa: ${event.map_url}` : "", `O seu convite: ${page}`].filter(Boolean).join("\n"),
    url: page,
  });

  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="convite.ics"',
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
