import { CalendarDays, ChevronRight, Gift, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import RsvpForm from "@/components/RsvpForm";
import { formatEventDate } from "@/lib/dates";
import type { GiftsView } from "@/lib/gifts";
import type { InviteView } from "@/lib/rsvp";
import { createClient } from "@/lib/supabase/server";

// Personal invite pages must never appear in search results.
export const metadata: Metadata = { title: "Convite", robots: { index: false, follow: false } };

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The page a guest opens from the QR code or link: their invitation and their answer. */
export default function InvitePage({ params }: PageProps<"/r/[token]">) {
  return (
    <main className="min-h-screen bg-linen px-4 py-8 text-ink sm:py-14">
      <div className="mx-auto w-full max-w-md">
        <Suspense fallback={<p className="pt-20 text-center text-muted">A abrir o convite…</p>}>
          <Invite params={params} />
        </Suspense>
        <p className="mt-8 text-center font-display text-[15px] text-muted">Pure Invite</p>
      </div>
    </main>
  );
}

async function Invite({ params }: Pick<PageProps<"/r/[token]">, "params">) {
  const { token } = await params;
  await connection(); // always rendered per request: the answer depends on the database right now
  const supabase = await createClient();
  const [{ data }, { data: giftData }] = await Promise.all([
    supabase.rpc("invite_by_token", { p_token: token }),
    supabase.rpc("gifts_by_token", { p_token: token }),
  ]);
  const invite = data as unknown as InviteView | null;
  const gifts = (giftData as unknown as GiftsView | null)?.gifts ?? [];

  if (!invite) {
    return (
      <div className="rounded-3xl bg-paper px-6 py-10 text-center shadow-paper">
        <h1 className="font-display text-[28px] font-semibold">Este convite não é válido</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          O link pode estar incompleto ou ter sido substituído. Peça um novo aos anfitriões.
        </p>
      </div>
    );
  }

  const { guest, event } = invite;
  const where = [event.venue_name, event.venue_address].filter(Boolean).join(", ");

  return (
    <>
      <article className="rounded-3xl bg-paper px-6 pb-8 pt-10 text-center shadow-paper">
        <p className="text-[15px] text-muted">Querido(a)</p>
        <h1 className="mt-1 font-display text-[40px] font-semibold leading-[1.1]" data-guest-name>
          {guest.name}
        </h1>
        <div className="mx-auto my-6 flex items-center justify-center gap-3" aria-hidden>
          <span className="h-px w-12 bg-wine/40" />
          <span className="h-1.5 w-1.5 rotate-45 bg-wine" />
          <span className="h-px w-12 bg-wine/40" />
        </div>
        <p className="text-[15px] text-muted">Tem um convite para</p>
        <p className="mt-1 font-display text-[28px] font-semibold leading-tight">{event.name}</p>

        {(event.starts_at || where) && (
          <dl className="mt-6 space-y-3 text-left text-[15px]">
            {event.starts_at && (
              <div className="flex items-start gap-3 rounded-2xl bg-linen/60 px-4 py-3">
                <CalendarDays size={20} className="mt-0.5 shrink-0 text-wine" aria-hidden />
                <div>
                  <dt className="sr-only">Quando</dt>
                  <dd>{capitalise(formatEventDate(event.starts_at))}</dd>
                </div>
              </div>
            )}
            {where && (
              <div className="flex items-start gap-3 rounded-2xl bg-linen/60 px-4 py-3">
                <MapPin size={20} className="mt-0.5 shrink-0 text-wine" aria-hidden />
                <div>
                  <dt className="sr-only">Onde</dt>
                  <dd>{where}</dd>
                  {event.map_url && (
                    <a
                      href={event.map_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block text-sm font-semibold text-wine underline underline-offset-2"
                    >
                      Ver no mapa
                    </a>
                  )}
                </div>
              </div>
            )}
          </dl>
        )}
      </article>

      <RsvpForm token={token} invite={invite} />

      {gifts.length > 0 && (
        <Link href={`/r/${token}/presentes`} className="mt-6 flex items-center gap-4 rounded-3xl bg-paper p-5 shadow-paper transition-colors hover:bg-white" data-gifts-link>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-wine-soft text-wine">
            <Gift size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-[21px] font-semibold leading-tight">Lista de presentes</span>
            <span className="block text-[13px] text-muted">
              {gifts.some((g) => g.mine > 0) ? "Veja ou mude o que vai oferecer" : "Escolha o que gostaria de oferecer"}
            </span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-wine" />
        </Link>
      )}
    </>
  );
}
