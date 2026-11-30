"use client";

import { FolderOpen, Sparkles, Upload } from "lucide-react";
import type { TemplateCategory, TemplateEvent } from "@/lib/standardTemplates";
import type { Design, Field, FontSet } from "@/lib/types";
import TemplateGallery from "./TemplateGallery";
import { ui } from "./ui";

/** First screen: what the app does, and the two ways to start. */
export default function Welcome({
  loading,
  dragOver,
  signedIn,
  onUpload,
  onSample,
  onOpenEvents,
  fonts,
  fontsReady,
  onTemplate,
  templateCategory,
  eventLabel,
  templateEvent,
}: {
  loading: boolean;
  dragOver: boolean;
  signedIn: boolean;
  onUpload: () => void;
  onSample: () => void;
  onOpenEvents: () => void;
  fonts: FontSet;
  fontsReady: boolean;
  onTemplate: (design: Design & { pageCount: number }, texts?: Omit<Field, "id">[]) => void;
  /** Templates for the event's kind come first. */
  templateCategory?: TemplateCategory | "all";
  /** The event being prepared (from «Novo evento»), to greet it by name. */
  eventLabel?: string | null;
  /** The event's date and place, written into the templates. */
  templateEvent?: TemplateEvent | null;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-6 py-10 text-center">
      {eventLabel ? (
        <>
          <p className="text-sm font-medium text-wine">{eventLabel}</p>
          <h1 className="mt-2 font-display text-[40px] font-semibold leading-[1.05] text-ink sm:text-[48px]">Agora, o design do convite</h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
            Escolha um modelo e mude os textos, ou traga o seu próprio design.
          </p>
        </>
      ) : (
        <>
          <h1 className="font-display text-[44px] font-semibold leading-[1.05] text-ink sm:text-[56px]">Um design, todos os nomes.</h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
            Traga o seu convite e a lista de convidados. Nós escrevemos o nome de cada pessoa e criamos um PDF para cada uma.
          </p>
        </>
      )}

      <button
        type="button"
        onClick={onUpload}
        disabled={loading}
        className={`group mt-9 flex w-full max-w-xl flex-col items-center rounded-3xl border-2 border-dashed px-8 py-10 transition-colors ${
          dragOver ? "border-wine bg-wine-soft" : "border-ink/15 bg-paper/70 hover:border-wine/50 hover:bg-paper"
        }`}
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-wine text-white shadow-sm transition-transform group-hover:-translate-y-0.5">
          <Upload size={24} />
        </span>
        <span className="mt-4 text-lg font-semibold text-ink">Arraste para aqui o seu convite</span>
        <span className="mt-1 text-sm text-muted">ou clique para escolher (PDF, PNG ou JPG)</span>
      </button>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={onSample} disabled={loading} className={ui.ghost}>
          <Sparkles size={16} /> Usar convite de exemplo
        </button>
        {signedIn && (
          <button type="button" onClick={onOpenEvents} className={ui.ghost}>
            <FolderOpen size={16} /> Abrir evento da conta
          </button>
        )}
      </div>
      {loading && <p className="mt-3 text-xs text-muted">A carregar…</p>}

      <section className="mt-12 w-full" aria-label="Modelos">
        <h2 className="font-display text-2xl font-semibold text-ink">Ou comece por um modelo</h2>
        <p className="mb-5 mt-1 text-sm text-muted">Escolha um e mude depois os textos, as letras e o lugar de cada coisa.</p>
        <TemplateGallery fonts={fonts} fontsReady={fontsReady} onPick={onTemplate} initialCategory={templateCategory} event={templateEvent} />
      </section>

      <ol className="mt-14 grid w-full gap-6 text-left sm:grid-cols-3">
        {[
          ["Prepare o convite", "O seu design, e onde vai o nome, a mesa ou um QR code."],
          ["Junte os convidados", "Escreva, cole a lista ou importe o Excel. Cada linha é um convite."],
          ["Envie", "Um PDF por pessoa, e um link para cada um dizer se vem."],
        ].map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-wine text-[13px] font-semibold text-white">
              {i + 1}
            </span>
            <span>
              <span className="block font-semibold text-ink">{title}</span>
              <span className="mt-1 block text-sm leading-relaxed text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
