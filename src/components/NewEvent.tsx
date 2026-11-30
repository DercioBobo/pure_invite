"use client";

import { ArrowLeft, ArrowRight, Baby, Briefcase, Cake, Church, GraduationCap, Heart, HeartHandshake, LoaderCircle, PartyPopper } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { endOfDayIso, fromLocalInput, toDateInput, toLocalInput } from "@/lib/dates";
import { EVENT_TYPES, eventType, type EventType } from "@/lib/eventTypes";
import { createProject, loadWorkspace, ProjectLimitError, renameProject, saveProject } from "@/lib/storage";
import { createEvent, type EventDetails } from "@/lib/sync";
import { Shell, useAccount } from "./AppShell";
import { ui } from "./ui";

const ICONS: Record<EventType, ReactNode> = {
  wedding: <Heart size={22} />,
  birthday: <Cake size={22} />,
  baptism: <Church size={22} />,
  anniversary: <HeartHandshake size={22} />,
  graduation: <GraduationCap size={22} />,
  baby_shower: <Baby size={22} />,
  corporate: <Briefcase size={22} />,
  other: <PartyPopper size={22} />,
};

const STEPS = ["Tipo", "Nome e data", "Local", "Respostas"] as const;

export type Draft = {
  type: EventType | null;
  name: string;
  startsAt: string | null;
  venueName: string;
  /** A Google Maps link or an address. */
  where: string;
  deadline: string | null;
};

/** What is known so far, in the shape of the event's details (only what was filled in). */
export function draftDetails(d: Draft): Partial<EventDetails> {
  const where = d.where.trim();
  const isLink = /^https:\/\//i.test(where);
  const out: Partial<EventDetails> = {};
  if (d.type) out.type = d.type;
  if (d.name.trim()) out.name = d.name.trim().slice(0, 200);
  if (d.startsAt) out.starts_at = d.startsAt;
  if (d.venueName.trim()) out.venue_name = d.venueName.trim().slice(0, 200);
  if (where && isLink) out.map_url = where.slice(0, 2000);
  if (where && !isLink) out.venue_address = where.slice(0, 500);
  if (d.deadline) out.rsvp_deadline = d.deadline;
  return out;
}

/**
 * «Novo evento»: the kind of event, its name and date, the place and the deadline to answer,
 * every step optional. Then the design, with the templates for that kind of event first.
 * Signed in, the event is created in the account; without an account, in this browser.
 */
export default function NewEvent() {
  const router = useRouter();
  const account = useAccount();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>({ type: null, name: "", startsAt: null, venueName: "", where: "", deadline: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const info = draft.type ? eventType(draft.type) : null;
  const last = step === STEPS.length - 1;

  async function finish(d: Draft) {
    setBusy(true);
    setError(null);
    const details = draftDetails(d);
    const name = details.name || (d.type ? eventType(d.type).label : "") || "O meu evento";
    try {
      if (account) {
        const id = await createEvent(name, details);
        router.push(`/criar?evento=${id}&passo=convite`);
        return;
      }
      // Without an account: an invitation in this browser, the details kept with it.
      const w = await loadWorkspace();
      const empty = !w.design && !w.project?.fields.length && !w.project?.guests;
      let id = w.activeId;
      if (empty) await renameProject(id, name);
      else id = (await createProject(name)).activeId;
      await saveProject(id, { fields: [], guests: null, guestImport: null, previewIndex: 0, eventName: name, details: { ...details, name } });
      // A full load: the editor may still hold the previous invitation in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/criar");
    } catch (e) {
      setBusy(false);
      if (e instanceof ProjectLimitError) {
        setError(
          <>
            Este navegador já tem 2 convites. Apague um no editor, ou{" "}
            <Link href="/entrar" className="font-medium underline">
              entre na sua conta
            </Link>
            .
          </>,
        );
      } else if ((e as Error).message.includes("2 eventos")) {
        setError(
          <>
            {(e as Error).message}{" "}
            <Link href="/eventos" className="font-medium underline">
              Os meus eventos
            </Link>
          </>,
        );
      } else {
        setError((e as Error).message);
      }
    }
  }

  const next = () => (last ? void finish(draft) : setStep((s) => s + 1));
  const skip = () => {
    // Skipping a step leaves its answers out.
    const cleared: Partial<Draft>[] = [{ type: null }, { name: "", startsAt: null }, { venueName: "", where: "" }, { deadline: null }];
    const d = { ...draft, ...cleared[step] };
    setDraft(d);
    if (last) void finish(d);
    else setStep((s) => s + 1);
  };

  return (
    <Shell back={account ? { href: "/eventos", label: "Os meus eventos" } : { href: "/", label: "Início" }} title="Novo evento" signIn>
      <main className="mx-auto w-full max-w-2xl px-6 py-10">
        <ol className="flex items-center gap-2" aria-label="Passos">
          {STEPS.map((label, i) => (
            <li key={label} className="flex flex-1 flex-col gap-1.5">
              <span className={`h-1 rounded-full ${i <= step ? "bg-wine" : "bg-ink/10"}`} />
              <span className={`text-xs ${i === step ? "font-semibold text-ink" : "text-muted"}`} aria-current={i === step ? "step" : undefined}>
                {label}
              </span>
            </li>
          ))}
        </ol>

        <section className="mt-8 rounded-3xl bg-paper p-7 shadow-paper" data-new-event-step={STEPS[step]}>
          {step === 0 && (
            <>
              <h1 className="font-display text-[32px] font-semibold leading-tight">Que evento é?</h1>
              <p className="mt-1 text-sm text-muted">Mostramos primeiro os modelos de convite que lhe ficam bem.</p>
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Tipo de evento">
                {EVENT_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={draft.type === t.id}
                    onClick={() => {
                      set({ type: t.id });
                      setStep(1);
                    }}
                    className={`flex flex-col items-center gap-2 rounded-2xl border px-3 py-5 text-sm font-medium transition-colors ${
                      draft.type === t.id ? "border-wine bg-wine-soft text-wine" : "border-hairline bg-white text-ink hover:border-wine/40"
                    }`}
                  >
                    <span className={draft.type === t.id ? "text-wine" : "text-muted"}>{ICONS[t.id]}</span>
                    {t.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h1 className="font-display text-[32px] font-semibold leading-tight">Como se chama, e quando é?</h1>
              <p className="mt-1 text-sm text-muted">O nome é só para si e para os convidados o reconhecerem na página de resposta.</p>
              <div className="mt-6 space-y-4">
                <label className={ui.label}>
                  Nome do evento
                  <input
                    autoFocus
                    value={draft.name}
                    onChange={(e) => set({ name: e.target.value })}
                    placeholder={info?.example ?? "Casamento da Ana e do João"}
                    maxLength={200}
                    className={`${ui.input} mt-1.5`}
                  />
                </label>
                <label className={ui.label}>
                  Data e hora
                  <input
                    type="datetime-local"
                    value={toLocalInput(draft.startsAt)}
                    onChange={(e) => set({ startsAt: fromLocalInput(e.target.value) })}
                    className={`${ui.input} mt-1.5`}
                  />
                  <span className={`${ui.hint} mt-1.5 block font-normal`}>Hora de Maputo.</span>
                </label>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="font-display text-[32px] font-semibold leading-tight">Onde é?</h1>
              <p className="mt-1 text-sm text-muted">Os convidados veem o local e abrem-no no mapa. O elemento «Local» do convite também o usa.</p>
              <div className="mt-6 space-y-4">
                <label className={ui.label}>
                  Nome do local
                  <input
                    autoFocus
                    value={draft.venueName}
                    onChange={(e) => set({ venueName: e.target.value })}
                    placeholder="Jardim Tunduru"
                    maxLength={200}
                    className={`${ui.input} mt-1.5`}
                  />
                </label>
                <label className={ui.label}>
                  Morada ou link do Google Maps
                  <input
                    value={draft.where}
                    onChange={(e) => set({ where: e.target.value })}
                    placeholder="https://maps.app.goo.gl/… ou a morada"
                    className={`${ui.input} mt-1.5`}
                  />
                  <span className={`${ui.hint} mt-1.5 block font-normal`}>
                    No Google Maps, procure o local e toque em <b>Partilhar → Copiar link</b>.
                  </span>
                </label>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="font-display text-[32px] font-semibold leading-tight">Até quando podem responder?</h1>
              <p className="mt-1 text-sm text-muted">Depois desta data, a página do convidado mostra a resposta mas já não a deixa mudar.</p>
              <div className="mt-6">
                <label className={ui.label}>
                  Responder até (inclusive)
                  <input
                    autoFocus
                    type="date"
                    value={toDateInput(draft.deadline)}
                    onChange={(e) => set({ deadline: endOfDayIso(e.target.value) })}
                    className={`${ui.input} mt-1.5`}
                  />
                </label>
              </div>
              <p className={`${ui.hint} mt-4`}>
                {account
                  ? "Acompanhantes, restrições alimentares e mensagens escolhem-se depois, nas definições do evento."
                  : "Sem conta, o evento fica neste navegador. Para os convidados responderem, entre na sua conta quando quiser enviar."}
              </p>
            </>
          )}

          {error && <p className="mt-5 text-sm text-danger">{error}</p>}

          <div className="mt-8 flex items-center gap-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep((s) => s - 1)} disabled={busy} className={ui.ghost}>
                <ArrowLeft size={16} /> Voltar
              </button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={skip} disabled={busy} className={ui.ghost}>
              Saltar
            </button>
            {step > 0 && (
              <button type="button" onClick={next} disabled={busy} className={ui.primary}>
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
                {last ? "Criar e escolher o design" : "Continuar"} {!busy && <ArrowRight size={16} />}
              </button>
            )}
          </div>
        </section>

        <p className="mt-5 text-center">
          <button type="button" onClick={() => void finish(draft)} disabled={busy} className="text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
            Saltar tudo e ir para o design
          </button>
        </p>
      </main>
    </Shell>
  );
}
