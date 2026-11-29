"use client";

import { CalendarPlus, Check, CircleHelp, HeartHandshake, LoaderCircle, Minus, Plus, X } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { markOpened, submitRsvp } from "@/app/r/[token]/actions";
import { formatEventDate } from "@/lib/dates";
import { describeAnswer, rsvpError, type InviteView, type Response, type RsvpState } from "@/lib/rsvp";
import { ui } from "./ui";

const OPTIONS: { value: Response; label: string; icon: React.ReactNode }[] = [
  { value: "yes", label: "Vou", icon: <Check size={22} strokeWidth={2.5} /> },
  { value: "maybe", label: "Talvez", icon: <CircleHelp size={22} /> },
  { value: "no", label: "Não vou", icon: <X size={22} strokeWidth={2.5} /> },
];

const firstName = (name: string) => name.split(/\s+|&/)[0] || name;

/** The guest's answer: three big choices, optional extras, then a confirmation they can change. */
export default function RsvpForm({ token, invite }: { token: string; invite: InviteView }) {
  const { event } = invite;
  const [state, formAction, pending] = useActionState<RsvpState, FormData>(submitRsvp, null);
  const saved = state?.ok ? state.rsvp : invite.rsvp;
  const [editing, setEditing] = useState(!invite.rsvp);
  const [shownState, setShownState] = useState<RsvpState>(null);
  const [response, setResponse] = useState<Response | null>(invite.rsvp?.response ?? null);
  const [companions, setCompanions] = useState(invite.rsvp?.companions ?? 0);

  // Count the visit once the page is really open in a browser (bots don't run this).
  useEffect(() => {
    void markOpened(token);
  }, [token]);

  // A successful answer switches to the confirmation.
  if (state !== shownState) {
    setShownState(state);
    if (state?.ok) setEditing(false);
  }

  const deadline = event.rsvp_deadline ? formatEventDate(event.rsvp_deadline).replace(/ às .*$/, "") : null;

  if (!invite.can_respond) {
    return (
      <section className="mt-6 rounded-3xl bg-paper p-6 text-center shadow-paper" data-rsvp-closed>
        <p className="font-display text-[24px] font-semibold">As respostas fecharam</p>
        <p className={`${ui.hint} mt-1`}>{deadline ? `Era possível responder até ${deadline}.` : "Já não é possível responder a este convite."}</p>
        {saved && (
          <p className="mt-4 text-sm">
            A sua resposta: <strong>{describeAnswer(saved.response, saved.companions)}</strong>
          </p>
        )}
      </section>
    );
  }

  if (saved && !editing) {
    const coming = saved.response !== "no";
    return (
      <section className="mt-6 rounded-3xl bg-paper p-6 text-center shadow-paper" data-rsvp-done>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-wine-soft text-wine">
          <HeartHandshake size={26} />
        </span>
        <p className="mt-4 font-display text-[28px] font-semibold leading-tight">Obrigado, {firstName(invite.guest.name)}!</p>
        <p className="mt-1 text-[15px] text-muted">
          {saved.response === "yes" ? "Ficamos muito felizes por contar consigo." : saved.response === "maybe" ? "Esperamos que consiga vir." : "Vamos sentir a sua falta."}
        </p>
        <p className="mt-5 rounded-2xl bg-linen/70 px-4 py-3 text-[15px]">
          A sua resposta: <strong data-answer>{describeAnswer(saved.response, saved.companions)}</strong>
        </p>
        {saved.message && <p className="mt-3 text-sm italic text-muted">«{saved.message}»</p>}
        <div className="mt-6 flex flex-col gap-2">
          {coming && event.starts_at && (
            <a href={`/r/${token}/calendario`} className={`${ui.primary} w-full py-3 text-[15px]`}>
              <CalendarPlus size={18} /> Adicionar ao calendário
            </a>
          )}
          <button type="button" onClick={() => setEditing(true)} className={`${ui.ghost} w-full py-3 text-[15px]`}>
            Mudar resposta
          </button>
        </div>
        {deadline && <p className="mt-3 text-xs text-muted">Pode mudar até {deadline}.</p>}
      </section>
    );
  }

  const max = Math.max(0, event.max_companions);
  const showCompanions = event.allow_companions && max > 0 && response === "yes";

  return (
    <form action={formAction} className="mt-6 rounded-3xl bg-paper p-6 shadow-paper">
      <input type="hidden" name="token" value={token} />
      <fieldset>
        <legend className="w-full text-center font-display text-[26px] font-semibold leading-tight">Vai poder estar presente?</legend>
        {deadline && <p className="mt-1 text-center text-sm text-muted">Por favor responda até {deadline}.</p>}
        <div className="mt-5 grid grid-cols-3 gap-2">
          {OPTIONS.map((o) => (
            <label
              key={o.value}
              className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2 py-4 text-[15px] font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wine ${
                response === o.value ? "border-wine bg-wine text-white" : "border-hairline bg-white text-ink hover:border-wine/40"
              }`}
            >
              <input
                type="radio"
                name="response"
                value={o.value}
                checked={response === o.value}
                onChange={() => setResponse(o.value)}
                className="sr-only"
                required
              />
              {o.icon}
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>

      {showCompanions && (
        <div className="mt-6">
          <label htmlFor="companions" className={ui.label}>
            Quantos acompanhantes vai trazer?
          </label>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCompanions((c) => Math.max(0, c - 1))}
              disabled={companions <= 0}
              aria-label="Menos um acompanhante"
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline bg-white disabled:opacity-30"
            >
              <Minus size={18} />
            </button>
            <input
              id="companions"
              name="companions"
              type="number"
              inputMode="numeric"
              min={0}
              max={max}
              value={companions}
              onChange={(e) => setCompanions(Math.min(max, Math.max(0, Number(e.target.value) || 0)))}
              className="h-12 w-16 rounded-2xl border border-hairline bg-white text-center text-lg font-semibold"
            />
            <button
              type="button"
              onClick={() => setCompanions((c) => Math.min(max, c + 1))}
              disabled={companions >= max}
              aria-label="Mais um acompanhante"
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline bg-white disabled:opacity-30"
            >
              <Plus size={18} />
            </button>
            <span className="text-sm text-muted" data-companions-max={max}>
              {invite.guest.seats ? `convite para ${invite.guest.seats} pessoas` : `no máximo ${max}`}
            </span>
          </div>
        </div>
      )}

      {event.ask_dietary && response === "yes" && (
        <label className={`${ui.label} mt-6`}>
          Alguma restrição alimentar?
          <input
            name="dietary"
            defaultValue={invite.rsvp?.dietary ?? ""}
            maxLength={500}
            placeholder="Por exemplo: vegetariano, sem glúten"
            className={`${ui.input} mt-2 py-3 text-[15px]`}
          />
        </label>
      )}

      {event.ask_message && response && (
        <label className={`${ui.label} mt-6`}>
          Uma mensagem para os anfitriões <span className="font-normal text-muted">(opcional)</span>
          <textarea
            name="message"
            defaultValue={invite.rsvp?.message ?? ""}
            maxLength={1000}
            rows={3}
            className={`${ui.input} mt-2 py-3 text-[15px]`}
          />
        </label>
      )}

      {state && !state.ok && (
        <p role="alert" className="mt-5 rounded-2xl bg-danger/5 px-4 py-3 text-sm text-danger">
          {rsvpError(state)}
        </p>
      )}

      <button type="submit" disabled={pending || !response} className={`${ui.primary} mt-6 w-full py-3.5 text-base`}>
        {pending ? <LoaderCircle size={18} className="animate-spin" /> : null}
        {pending ? "A enviar…" : invite.rsvp ? "Guardar alteração" : "Enviar resposta"}
      </button>
      {invite.rsvp && (
        <button type="button" onClick={() => setEditing(false)} className={`${ui.ghost} mt-2 w-full`}>
          Cancelar
        </button>
      )}
    </form>
  );
}
