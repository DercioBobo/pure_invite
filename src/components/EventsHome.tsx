"use client";

import { CalendarDays, CloudUpload, LoaderCircle, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { computeStats, loadDashboard, type Stats } from "@/lib/dashboard";
import { formatEventDate } from "@/lib/dates";
import { eventType } from "@/lib/eventTypes";
import { peekActive } from "@/lib/storage";
import { listEvents, type EventSummary } from "@/lib/sync";
import { Shell, useAccount } from "./AppShell";
import EventThumb from "./EventThumb";
import { ui } from "./ui";

/** How many events an account can have (the database refuses more: «event_limit»). */
export const MAX_EVENTS = 2;

const capitalise = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «Os meus eventos»: where a host lands after signing in. Each event leads to its own page. */
export default function EventsHome() {
  const account = useAccount();
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [stats, setStats] = useState<Record<string, Stats>>({});
  const [error, setError] = useState<string | null>(null);
  // Work in this browser that is not in the account yet (made before signing in).
  const [unsaved, setUnsaved] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    let live = true;
    listEvents().then(
      (list) => {
        if (!live) return;
        setEvents(list);
        for (const ev of list)
          loadDashboard(ev.id).then(
            (d) => live && d && setStats((s) => ({ ...s, [ev.id]: computeStats(d.guests) })),
            () => {},
          );
      },
      (e: Error) => live && setError(e.message),
    );
    peekActive()
      .then((p) => live && p?.hasWork && !p.eventId && !p.localOnly && setUnsaved(p.name))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [account]);

  if (account === undefined || (account && !events && !error)) {
    return (
      <Shell back={null} title="Os meus eventos">
        <p className="flex items-center justify-center gap-2 py-32 text-muted">
          <LoaderCircle size={18} className="animate-spin" /> A carregar os seus eventos…
        </p>
      </Shell>
    );
  }

  if (!account) {
    return (
      <Shell back={null} title="Os meus eventos">
        <div className="mx-auto mt-24 max-w-sm rounded-3xl bg-paper p-8 text-center shadow-paper">
          <h1 className="font-display text-[28px] font-semibold">Entre para ver os seus eventos</h1>
          <p className={`${ui.hint} mt-2`}>Na conta ficam os convites, os convidados e as respostas de cada evento.</p>
          <Link href="/entrar" className={`${ui.primary} mt-6 w-full`}>
            Entrar
          </Link>
          <Link href="/criar" className={`${ui.ghost} mt-2 w-full`}>
            Continuar sem conta
          </Link>
        </div>
      </Shell>
    );
  }

  const list = events ?? [];
  const full = list.length >= MAX_EVENTS;

  return (
    <Shell back={null} title="Os meus eventos">
      <main className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[40px] font-semibold leading-tight">Os meus eventos</h1>
            <p className="mt-1 text-sm text-muted">
              {list.length === 0
                ? "Comece pelo evento: o tipo, a data e o local. Depois, o convite."
                : `${list.length} de ${MAX_EVENTS} eventos na sua conta.`}
            </p>
          </div>
          {!full && (
            <Link href="/eventos/novo" className={ui.primary}>
              <Plus size={16} /> Novo evento
            </Link>
          )}
        </div>

        {unsaved && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl bg-wine-soft px-5 py-4 text-sm text-wine">
            <CloudUpload size={18} className="shrink-0" />
            <span className="min-w-0 flex-1">
              «{unsaved}» está só neste navegador. Abra-o para o guardar na sua conta.
            </span>
            <Link href="/criar" className={`${ui.secondary} py-1.5`}>
              Abrir
            </Link>
          </div>
        )}
        {error && <p className="mt-6 text-sm text-danger">{error}</p>}

        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((ev) => {
            const s = stats[ev.id];
            const answered = s ? s.yes + s.maybe + s.no : 0;
            return (
              <li key={ev.id}>
                <Link
                  href={`/evento/${ev.id}`}
                  data-event-card={ev.name}
                  className="group flex h-full flex-col overflow-hidden rounded-3xl bg-paper shadow-paper transition-all hover:-translate-y-0.5 hover:shadow-float"
                >
                  <span className="flex h-52 items-center justify-center bg-linen/70 p-4">
                    <EventThumb eventId={ev.id} size={190} />
                  </span>
                  <span className="flex flex-1 flex-col gap-1 p-5">
                    <span className="text-xs font-medium uppercase tracking-wide text-wine">{eventType(ev.type).label}</span>
                    <span className="font-display text-[22px] font-semibold leading-tight text-ink">{ev.name}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                      <CalendarDays size={14} /> {ev.starts_at ? capitalise(formatEventDate(ev.starts_at)) : "Sem data"}
                    </span>
                    {ev.venue_name && (
                      <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
                        <MapPin size={14} /> {ev.venue_name}
                      </span>
                    )}
                    <span className="mt-auto pt-3 text-[13px] text-ink/80" data-event-stats>
                      {!s
                        ? " "
                        : s.invited === 0
                          ? "Ainda sem convidados"
                          : `${answered} de ${s.invited} responderam · ${s.people} ${s.people === 1 ? "pessoa confirmada" : "pessoas confirmadas"}`}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
          <li>
            {full ? (
              <div className="flex h-full min-h-60 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-ink/10 p-6 text-center text-sm text-muted">
                A conta tem {MAX_EVENTS} eventos, o máximo por agora. Para criar outro, apague um nas definições do evento.
              </div>
            ) : (
              <Link
                href="/eventos/novo"
                className="flex h-full min-h-60 flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-ink/15 p-6 text-center transition-colors hover:border-wine/50 hover:bg-paper/60"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-wine text-white">
                  <Plus size={22} />
                </span>
                <span className="font-semibold text-ink">Novo evento</span>
                <span className="text-sm text-muted">Tipo, data, local e prazo de resposta. Tudo opcional.</span>
              </Link>
            )}
          </li>
        </ul>
      </main>
    </Shell>
  );
}
