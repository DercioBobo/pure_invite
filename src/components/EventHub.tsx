"use client";

import { CalendarDays, ChevronRight, Clock, Gift, ListChecks, LoaderCircle, MapPin, Palette, Send, Settings2, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { computeStats, loadDashboard, type Stats } from "@/lib/dashboard";
import { formatEventDate } from "@/lib/dates";
import { eventType } from "@/lib/eventTypes";
import { countGifts } from "@/lib/giftsDb";
import { eventMapOf, mapUrl } from "@/lib/maps";
import { loadEventDetails, type EventDetails } from "@/lib/sync";
import { Shell, useAccount } from "./AppShell";
import EventThumb from "./EventThumb";
import { ui } from "./ui";

const COLORS = { yes: "#7b2142", maybe: "#a8834a", no: "#b9aeb2", none: "#e7e0dc" } as const;
const capitalise = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** «Faltam 12 dias», «É hoje», «Foi há 3 dias» (calendar days in Maputo). */
export function countdown(iso: string, now = new Date()): string {
  const day = (d: Date) => new Date(d.toLocaleDateString("en-CA", { timeZone: "Africa/Maputo" })).getTime();
  const days = Math.round((day(new Date(iso)) - day(now)) / 86_400_000);
  if (days === 0) return "É hoje";
  if (days === 1) return "É amanhã";
  if (days > 1) return `Faltam ${days} dias`;
  return days === -1 ? "Foi ontem" : `Foi há ${-days} dias`;
}

type Loaded = { details: EventDetails; stats: Stats; gifts: number };

/** One event: when and where, how the answers are going, and the way to each part of it. */
export default function EventHub({ eventId }: { eventId: string }) {
  const account = useAccount();
  const [data, setData] = useState<Loaded | null | undefined>(undefined);

  useEffect(() => {
    if (!account) return;
    let live = true;
    Promise.all([loadEventDetails(eventId), loadDashboard(eventId), countGifts(eventId).catch(() => 0)]).then(
      ([details, dash, gifts]) => live && setData(dash ? { details, stats: computeStats(dash.guests), gifts } : null),
      () => live && setData(null),
    );
    return () => {
      live = false;
    };
  }, [account, eventId]);

  if (account !== null && data === undefined) {
    return (
      <Shell>
        <p className="flex items-center justify-center gap-2 py-32 text-muted">
          <LoaderCircle size={18} className="animate-spin" /> A carregar o evento…
        </p>
      </Shell>
    );
  }
  if (!data) {
    return (
      <Shell>
        <div className="mx-auto mt-24 max-w-sm rounded-3xl bg-paper p-8 text-center shadow-paper">
          <h1 className="font-display text-[28px] font-semibold">{account ? "Evento não encontrado" : "Entre para ver o evento"}</h1>
          <p className={`${ui.hint} mt-2`}>{account ? "Este evento não existe ou pertence a outra conta." : "Os eventos ficam na conta de quem os criou."}</p>
          <Link href={account ? "/eventos" : "/entrar"} className={`${ui.primary} mt-6`}>
            {account ? "Os meus eventos" : "Entrar"}
          </Link>
        </div>
      </Shell>
    );
  }

  const { details: d, stats: s, gifts } = data;
  const answered = s.yes + s.maybe + s.no;
  const place = eventMapOf(d);
  const editor = (passo: string) => `/criar?evento=${eventId}&passo=${passo}`;
  const missing = [!d.starts_at && "a data", !place && "o local"].filter(Boolean) as string[];

  return (
    <Shell>
      <main className="mx-auto w-full max-w-5xl px-6 py-10">
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-wine">{eventType(d.type).label}</p>
            <h1 className="mt-1 font-display text-[40px] font-semibold leading-tight">{d.name}</h1>
            <ul className="mt-4 space-y-2 text-[15px] text-ink/85">
              <li className="flex items-center gap-2.5" data-event-date>
                <CalendarDays size={17} className="shrink-0 text-muted" />
                {d.starts_at ? (
                  <>
                    {capitalise(formatEventDate(d.starts_at))}
                    <span className="rounded-full bg-wine-soft px-2.5 py-0.5 text-xs font-semibold text-wine">{countdown(d.starts_at)}</span>
                  </>
                ) : (
                  <span className="text-muted">Sem data</span>
                )}
              </li>
              <li className="flex items-center gap-2.5" data-event-place>
                <MapPin size={17} className="shrink-0 text-muted" />
                {place ? (
                  <>
                    <span className="truncate">{[d.venue_name, d.venue_address].filter(Boolean).join(", ") || "Local no mapa"}</span>
                    <a href={mapUrl(place)} target="_blank" rel="noopener noreferrer" className="shrink-0 text-sm font-medium text-wine underline-offset-2 hover:underline">
                      Mapa
                    </a>
                  </>
                ) : (
                  <span className="text-muted">Sem local</span>
                )}
              </li>
              <li className="flex items-center gap-2.5" data-event-deadline>
                <Clock size={17} className="shrink-0 text-muted" />
                {d.rsvp_deadline ? (
                  `Respostas até ${formatEventDate(d.rsvp_deadline).replace(/ às .*$/, "")}`
                ) : (
                  <span className="text-muted">Sem prazo para responder</span>
                )}
              </li>
            </ul>
            {missing.length > 0 && (
              <p className="mt-4 text-sm text-muted">
                Falta {missing.join(" e ")}.{" "}
                <Link href={`/evento/${eventId}/definicoes`} className="font-medium text-wine underline-offset-2 hover:underline">
                  Definir
                </Link>
              </p>
            )}

            {/* How the answers are going. */}
            <section className="mt-8 rounded-3xl bg-paper p-6 shadow-paper">
              {s.invited === 0 ? (
                <p className="text-sm text-muted">Ainda sem convidados. Junte a lista e, depois de enviar os convites, as respostas aparecem aqui.</p>
              ) : (
                <>
                  <p className="flex flex-wrap items-baseline gap-x-3" data-people={s.people}>
                    <span className="font-display text-[48px] font-semibold leading-none text-wine [font-variant-numeric:lining-nums]">{s.people}</span>
                    <span className="text-lg font-medium">{s.people === 1 ? "pessoa confirmada" : "pessoas confirmadas"}</span>
                  </p>
                  <p className="mt-1.5 text-sm text-muted">
                    {answered} de {s.invited} convites responderam, {s.opened} {s.opened === 1 ? "abriu" : "abriram"} o convite.
                  </p>
                  <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-linen" aria-hidden>
                    {(["yes", "maybe", "no", "none"] as const).map((k) =>
                      s[k] > 0 ? <span key={k} style={{ width: `${(s[k] / Math.max(1, s.invited)) * 100}%`, background: COLORS[k] }} /> : null,
                    )}
                  </div>
                </>
              )}
            </section>
          </div>

          <Link
            href={editor("convite")}
            className="group flex flex-col items-center gap-3 self-start rounded-3xl bg-paper p-4 shadow-paper transition-all hover:-translate-y-0.5 hover:shadow-float"
            aria-label="Abrir o convite no editor"
          >
            <span className="flex h-72 w-full items-center justify-center rounded-2xl bg-linen/70 p-3">
              <EventThumb
                eventId={eventId}
                size={240}
                empty={<span className="px-4 text-center text-sm text-muted">Ainda sem design. Escolha um modelo ou traga o seu.</span>}
              />
            </span>
            <span className="text-sm font-semibold text-wine">Editar o convite</span>
          </Link>
        </div>

        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Partes do evento">
          <Part href={editor("convite")} icon={<Palette size={20} />} title="Convite" text="O design e o que se escreve nele." />
          <Part
            href={editor("convidados")}
            icon={<Users size={20} />}
            title="Convidados"
            text={s.invited ? `${s.invited} ${s.invited === 1 ? "convite" : "convites"}, mesas e plano da sala.` : "A lista, as mesas e o plano da sala."}
          />
          <Part href={editor("enviar")} icon={<Send size={20} />} title="Enviar" text="Os PDFs, e cada link por WhatsApp." />
          <Part
            href={`/evento/${eventId}/respostas`}
            icon={<ListChecks size={20} />}
            title="Respostas"
            text={s.invited ? `${answered} de ${s.invited} responderam.` : "Quem vem, ao vivo."}
          />
          <Part
            href={`/evento/${eventId}/presentes`}
            icon={<Gift size={20} />}
            title="Lista de presentes"
            text={gifts ? `${gifts} ${gifts === 1 ? "presente" : "presentes"}.` : "O que gostariam de receber."}
          />
          <Part href={`/evento/${eventId}/definicoes`} icon={<Settings2 size={20} />} title="Definições" text="Data, local, prazo e o que se pergunta." />
        </ul>
      </main>
    </Shell>
  );
}

function Part({ href, icon, title, text }: { href: string; icon: ReactNode; title: string; text: string }) {
  return (
    <li>
      <Link
        href={href}
        data-part={title}
        className="group flex h-full items-center gap-4 rounded-2xl bg-paper p-5 shadow-paper transition-all hover:-translate-y-0.5 hover:shadow-float"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-wine-soft text-wine">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">{title}</span>
          <span className="block text-[13px] leading-snug text-muted">{text}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}
