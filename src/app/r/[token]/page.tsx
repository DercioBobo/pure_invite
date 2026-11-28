import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatEventDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

// Personal invite pages must never appear in search results.
export const metadata: Metadata = { title: "Convite", robots: { index: false, follow: false } };

interface InviteView {
  guest: { name: string };
  event: { name: string; starts_at: string | null; venue_name: string | null; venue_address: string | null; map_url: string | null };
}

/**
 * The page a guest opens from the QR code or link. For now it confirms the link works
 * (guest name and event); the full RSVP form arrives in the next step.
 */
export default function InvitePage({ params }: PageProps<"/r/[token]">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 p-4 text-stone-900">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
        <Suspense fallback={<p className="text-stone-500">A abrir o convite…</p>}>
          <Invite params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Invite({ params }: Pick<PageProps<"/r/[token]">, "params">) {
  const { token } = await params;
  await connection(); // always rendered per request: the answer depends on the database right now
  const supabase = await createClient();
  const { data } = await supabase.rpc("invite_by_token", { p_token: token });
  const invite = data as InviteView | null;

  if (!invite) {
    return (
      <>
        <h1 className="text-lg font-semibold">Este convite não é válido</h1>
        <p className="mt-2 text-sm text-stone-600">O link pode estar incompleto ou ter sido substituído. Peça um novo aos anfitriões.</p>
      </>
    );
  }

  const { guest, event } = invite;
  return (
    <>
      <p className="text-sm text-stone-500">Olá,</p>
      <h1 className="mt-1 text-2xl font-semibold" data-guest-name>
        {guest.name}
      </h1>
      <p className="mt-4 text-sm text-stone-600">Está convidado(a) para</p>
      <p className="mt-1 text-lg font-medium">{event.name}</p>
      {event.starts_at && <p className="mt-2 text-sm text-stone-600">{formatEventDate(event.starts_at)}</p>}
      {(event.venue_name || event.venue_address) && (
        <p className="mt-1 text-sm text-stone-600">{[event.venue_name, event.venue_address].filter(Boolean).join(" · ")}</p>
      )}
      {event.map_url && (
        <a href={event.map_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-medium text-rose-700 underline">
          Ver no mapa
        </a>
      )}
      <p className="mt-6 rounded-lg bg-stone-50 p-3 text-xs text-stone-500">Em breve poderá confirmar a sua presença nesta página.</p>
    </>
  );
}
