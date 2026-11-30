"use client";

import {
  ArrowLeft,
  Check,
  CircleHelp,
  Copy,
  Download,
  Eye,
  Gift,
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  RefreshCw,
  Search,
  Send,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeStats,
  exportWorkbook,
  guestPhone,
  inviteMessage,
  loadDashboard,
  matches,
  replaceLink,
  setAnswer,
  whatsappLink,
  type DashboardData,
  type Filter,
  type GuestRow,
} from "@/lib/dashboard";
import { formatEventDate } from "@/lib/dates";
import type { Response } from "@/lib/rsvp";
import { createClient } from "@/lib/supabase/client";
import { fetchLinkTokens } from "@/lib/sync";
import { downloadBytes, XLSX_MIME } from "@/lib/template";
import Modal from "./Modal";
import { Wordmark } from "./TopBar";
import { Menu, MenuItem, ui } from "./ui";

const COLORS = { yes: "#7b2142", maybe: "#a8834a", no: "#b9aeb2", none: "#e7e0dc" } as const;
const PAGE = 100;

const ANSWER_CHIP: Record<Response, { label: string; cls: string }> = {
  yes: { label: "Vem", cls: "bg-wine text-white" },
  maybe: { label: "Talvez", cls: "bg-[#a8834a]/15 text-[#7a5d2f]" },
  no: { label: "Não vem", cls: "bg-ink/10 text-ink/70" },
};

const capitalise = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const shortDate = (iso: string) =>
  new Date(iso).toLocaleString("pt-PT", { timeZone: "Africa/Maputo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function Dashboard({ eventId }: { eventId: string }) {
  const [data, setData] = useState<DashboardData | null | undefined>(undefined); // undefined = loading
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [live, setLive] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<GuestRow | null>(null);
  const tokens = useRef<Record<string, string> | null>(null);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await loadDashboard(eventId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [eventId]);

  // First load, then live updates when guests answer or open their invite.
  useEffect(() => {
    const db = createClient();
    let channel: ReturnType<typeof db.channel> | null = null;
    let cancelled = false;
    (async () => {
      const { data: s } = await db.auth.getSession();
      if (cancelled) return;
      setSignedIn(!!s.session);
      if (!s.session) return setData(null);
      await reload();
      db.realtime.setAuth(s.session.access_token); // realtime applies row-level security with this token
      const schedule = () => {
        if (reloadTimer.current) clearTimeout(reloadTimer.current);
        reloadTimer.current = setTimeout(() => void reload(), 400);
      };
      channel = db
        .channel(`event-${eventId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "rsvps", filter: `event_id=eq.${eventId}` }, schedule)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "invites", filter: `event_id=eq.${eventId}` }, schedule)
        // "Subscribed" comes before the database stream is ready; only then is it really live.
        // Reload at that moment to catch answers that arrived in between.
        .on("system", {}, (p: { extension?: string; status?: string }) => {
          if (p.extension === "postgres_changes" && p.status === "ok") {
            setLive(true);
            schedule();
          }
        })
        .subscribe((status) => status !== "SUBSCRIBED" && setLive(false));
    })();

    // Safety nets: refresh when the host returns to the tab, and every minute.
    const onVisible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onVisible);
    const every = setInterval(() => document.visibilityState === "visible" && void reload(), 60_000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(every);
      if (channel) void db.removeChannel(channel);
    };
  }, [eventId, reload]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const stats = useMemo(() => (data ? computeStats(data.guests) : null), [data]);
  const visible = useMemo(() => (data ? data.guests.filter((g) => matches(g, filter, query.trim())) : []), [data, filter, query]);
  const secondaryColumn = useMemo(() => data?.event.guest_columns.find((c) => /mesa|table/i.test(c)) ?? null, [data]);

  async function linkFor(guestId: string): Promise<string> {
    tokens.current ??= await fetchLinkTokens(eventId);
    const t = tokens.current[guestId];
    if (!t) throw new Error("Este convidado ainda não tem link. Gere os convites primeiro.");
    return `${window.location.origin}/r/${t}`;
  }

  async function act(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      setToast((e as Error).message);
    }
  }

  if (data === undefined || signedIn === undefined) {
    return (
      <Shell>
        <p className="flex items-center justify-center gap-2 py-32 text-muted">
          <LoaderCircle size={18} className="animate-spin" /> A carregar as respostas…
        </p>
      </Shell>
    );
  }

  if (data === null) {
    return (
      <Shell>
        <div className="mx-auto mt-24 max-w-sm rounded-3xl bg-paper p-8 text-center shadow-paper">
          <h1 className="font-display text-[28px] font-semibold">{signedIn ? "Evento não encontrado" : "Entre para ver as respostas"}</h1>
          <p className={`${ui.hint} mt-2`}>
            {signedIn ? "Este evento não existe ou pertence a outra conta." : "As respostas dos convidados ficam na conta de quem criou o evento."}
          </p>
          <Link href={signedIn ? "/criar" : "/entrar"} className={`${ui.primary} mt-6`}>
            {signedIn ? "Voltar ao editor" : "Entrar"}
          </Link>
        </div>
      </Shell>
    );
  }

  const s = stats!;
  const answered = s.yes + s.maybe + s.no;
  const noLinks = data.guests.length > 0 && !data.guests.some((g) => g.hasInvite);
  const chips: { id: Filter; label: string; n: number; color?: string }[] = [
    { id: "all", label: "Todos", n: s.invited },
    { id: "yes", label: "Vêm", n: s.yes, color: COLORS.yes },
    { id: "maybe", label: "Talvez", n: s.maybe, color: COLORS.maybe },
    { id: "no", label: "Não vêm", n: s.no, color: COLORS.no },
    { id: "none", label: "Sem resposta", n: s.none, color: COLORS.none },
    { id: "unopened", label: "Ainda não abriram", n: data.guests.filter((g) => !g.openedAt && !g.response).length },
  ];

  return (
    <Shell
      actions={
        <>
        <Link href={`/evento/${eventId}/presentes`} className={ui.ghost}>
          <Gift size={16} /> Lista de presentes
        </Link>
        <button
          onClick={() => downloadBytes(exportWorkbook(data), `respostas-${data.event.name.slice(0, 40)}.xlsx`, XLSX_MIME)}
          disabled={data.guests.length === 0}
          className={ui.secondary}
        >
          <Download size={16} /> Exportar Excel
        </button>
        </>
      }
    >
      <div className="mx-auto w-full max-w-6xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[40px] font-semibold leading-tight">{data.event.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {data.event.starts_at ? capitalise(formatEventDate(data.event.starts_at)) : "Sem data definida"}
              {data.event.rsvp_deadline && `. Respostas até ${formatEventDate(data.event.rsvp_deadline).replace(/ às .*$/, "")}`}
            </p>
          </div>
          <span className={`flex items-center gap-2 text-[13px] ${live ? "text-emerald-700" : "text-muted"}`} title="As respostas aparecem aqui assim que chegam">
            <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-emerald-600" : "bg-muted/40"}`} />
            {live ? "Ao vivo" : "A ligar…"}
          </span>
        </div>

        {/* The headline: how many people are coming. */}
        <section className="mt-8 rounded-3xl bg-paper p-7 shadow-paper">
          <p className="flex flex-wrap items-baseline gap-x-3" data-people={s.people}>
            <span className="font-display text-[64px] font-semibold leading-none text-wine [font-variant-numeric:lining-nums]">{s.people}</span>
            <span className="text-xl font-medium">{s.people === 1 ? "pessoa confirmada" : "pessoas confirmadas"}</span>
          </p>
          <p className="mt-2 text-sm text-muted">
            {answered} de {s.invited} convites responderam, {s.opened} {s.opened === 1 ? "abriu" : "abriram"} o convite.
          </p>

          <div className="mt-6 flex h-3 overflow-hidden rounded-full bg-linen" role="img" aria-label={`${s.yes} vêm, ${s.maybe} talvez, ${s.no} não vêm, ${s.none} sem resposta`}>
            {(["yes", "maybe", "no", "none"] as const).map((k) =>
              s[k] > 0 ? <span key={k} style={{ width: `${(s[k] / Math.max(1, s.invited)) * 100}%`, background: COLORS[k] }} /> : null,
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filtrar convidados">
            {chips.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setFilter(c.id);
                  setShown(PAGE);
                }}
                aria-pressed={filter === c.id}
                data-filter={c.id}
                className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                  filter === c.id ? "border-ink bg-ink text-paper" : "border-hairline bg-white hover:border-ink/25"
                }`}
              >
                {c.color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />}
                {c.label}
                <span className={`tabular-nums ${filter === c.id ? "text-paper/70" : "text-muted"}`}>{c.n}</span>
              </button>
            ))}
          </div>
        </section>

        {noLinks && (
          <p className="mt-6 rounded-2xl bg-wine-soft px-5 py-4 text-sm text-wine">
            Os links dos convidados são criados quando gera os convites com o QR code (no editor, passo «Gerar»).
          </p>
        )}

        <section className="mt-6 rounded-3xl bg-paper shadow-paper">
          <div className="flex flex-wrap items-center gap-3 border-b border-hairline px-5 py-4">
            <label className="relative min-w-60 flex-1">
              <span className="sr-only">Procurar convidado</span>
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShown(PAGE);
                }}
                placeholder="Procurar convidado"
                className={`${ui.input} pl-9`}
              />
            </label>
            <span className="text-sm text-muted">
              {visible.length} {visible.length === 1 ? "convidado" : "convidados"}
            </span>
          </div>

          {data.guests.length === 0 ? (
            <p className="px-6 py-16 text-center text-muted">Ainda não há convidados. No editor, junte a lista no passo «Convidados».</p>
          ) : visible.length === 0 ? (
            <p className="px-6 py-16 text-center text-muted">Nenhum convidado neste filtro.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-[13px] text-muted">
                  <tr className="border-b border-hairline">
                    <th className="px-5 py-3 font-medium">Convidado</th>
                    <th className="px-3 py-3 font-medium">Resposta</th>
                    <th className="px-3 py-3 text-right font-medium">Pessoas</th>
                    <th className="px-3 py-3 font-medium">Mensagem</th>
                    <th className="px-3 py-3 font-medium">Abriu</th>
                    <th className="w-12 px-3 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(0, shown).map((g) => (
                    <tr key={g.id} className="border-b border-hairline/70 last:border-0 hover:bg-linen/30" data-guest-row={g.name}>
                      <td className="px-5 py-3">
                        <span className="block font-medium">{g.name}</span>
                        {secondaryColumn && g.data[secondaryColumn] && (
                          <span className="block text-xs text-muted">
                            {secondaryColumn}: {g.data[secondaryColumn]}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {g.response ? (
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${ANSWER_CHIP[g.response].cls}`} data-answer>
                            {ANSWER_CHIP[g.response].label}
                            {g.source === "host" && <span className="font-normal opacity-75">(anfitrião)</span>}
                          </span>
                        ) : (
                          <span className="text-xs text-muted" data-answer>
                            Sem resposta
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{g.response === "yes" ? 1 + g.companions : "–"}</td>
                      <td className="max-w-72 px-3 py-3">
                        {(g.message || g.dietary) && (
                          <span className="block truncate text-[13px] text-ink/80" title={[g.message, g.dietary && `Alimentação: ${g.dietary}`].filter(Boolean).join("\n")}>
                            {g.message}
                            {g.dietary && <span className="text-muted">{g.message ? " · " : ""}Alimentação: {g.dietary}</span>}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-[13px] text-muted">
                        {g.openedAt ? (
                          <span className="inline-flex items-center gap-1" title={`Abriu a ${shortDate(g.openedAt)}`}>
                            <Eye size={14} /> {shortDate(g.openedAt)}
                          </span>
                        ) : (
                          "–"
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Menu
                          label={`Ações para ${g.name}`}
                          triggerProps={{ className: ui.icon }}
                          trigger={<MoreHorizontal size={18} />}
                        >
                          {(close) => (
                            <>
                              <p className="px-3 pb-1 pt-1 text-xs text-muted">Marcar resposta (ex.: por telefone)</p>
                              <MenuItem icon={<Check size={16} />} onClick={() => (close(), act(async () => (await setAnswer(eventId, g.id, "yes", g.companions), await reload())))}>
                                Vem
                              </MenuItem>
                              <MenuItem icon={<CircleHelp size={16} />} onClick={() => (close(), act(async () => (await setAnswer(eventId, g.id, "maybe"), await reload())))}>
                                Talvez
                              </MenuItem>
                              <MenuItem icon={<X size={16} />} onClick={() => (close(), act(async () => (await setAnswer(eventId, g.id, "no"), await reload())))}>
                                Não vem
                              </MenuItem>
                              {g.response && (
                                <MenuItem onClick={() => (close(), act(async () => (await setAnswer(eventId, g.id, null), await reload())))}>
                                  <span className="pl-7">Limpar resposta</span>
                                </MenuItem>
                              )}
                              <div className="my-1.5 border-t border-hairline" />
                              <MenuItem
                                icon={<Copy size={16} />}
                                onClick={() =>
                                  (close(),
                                  act(async () => {
                                    await navigator.clipboard.writeText(await linkFor(g.id));
                                    setToast("Link copiado.");
                                  }))
                                }
                              >
                                Copiar link
                              </MenuItem>
                              <MenuItem
                                icon={<Send size={16} />}
                                onClick={() =>
                                  (close(),
                                  act(async () => {
                                    const link = await linkFor(g.id);
                                    window.open(whatsappLink(guestPhone(g.data), inviteMessage(g.name, data.event.name, link)), "_blank", "noopener");
                                  }))
                                }
                              >
                                Enviar por WhatsApp
                              </MenuItem>
                              <MenuItem icon={<RefreshCw size={16} />} onClick={() => (close(), setReplacing(g))}>
                                Substituir link
                              </MenuItem>
                            </>
                          )}
                        </Menu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visible.length > shown && (
                <div className="border-t border-hairline p-4 text-center">
                  <button onClick={() => setShown((n) => n + PAGE)} className={ui.ghost}>
                    Mostrar mais {Math.min(PAGE, visible.length - shown)}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
      </div>

      {replacing && (
        <Modal
          title="Substituir o link?"
          description={`${replacing.name} recebe um link novo. O link e o QR code antigos deixam de funcionar.`}
          onClose={() => setReplacing(null)}
          footer={
            <>
              <button className={ui.ghost} onClick={() => setReplacing(null)}>
                Cancelar
              </button>
              <button
                className={ui.primary}
                onClick={() =>
                  act(async () => {
                    const token = await replaceLink(eventId, replacing.id);
                    if (tokens.current) tokens.current[replacing.id] = token;
                    setReplacing(null);
                    await navigator.clipboard.writeText(`${window.location.origin}/r/${token}`).catch(() => {});
                    setToast("Link novo criado e copiado. Gere de novo o convite desta pessoa e reenvie-o.");
                    await reload();
                  })
                }
              >
                Substituir link
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-ink/80">
            Use isto quando um convite foi enviado à pessoa errada ou partilhado. Depois, gere de novo o PDF desta pessoa no editor: o QR code novo
            aponta para o link novo.
          </p>
        </Modal>
      )}

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-float">
          <MessageCircle size={16} /> {toast}
        </div>
      )}
    </Shell>
  );
}

/** The page frame of an event's pages (Respostas, Lista de presentes). */
export function Shell({ children, actions, title = "Respostas" }: { children: React.ReactNode; actions?: React.ReactNode; title?: string }) {
  return (
    <div className="min-h-screen bg-linen text-ink">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-5 border-b border-hairline bg-paper px-5">
        <Wordmark />
        <Link href="/criar" className={ui.ghost}>
          <ArrowLeft size={16} /> Editor
        </Link>
        <span className="font-display text-[22px] font-semibold text-ink/80">{title}</span>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </header>
      {children}
    </div>
  );
}
