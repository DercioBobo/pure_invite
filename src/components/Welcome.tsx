"use client";

import { FolderOpen, Sparkles, Upload } from "lucide-react";
import { ui } from "./ui";

/** First screen: what the app does, and the two ways to start. */
export default function Welcome({
  loading,
  dragOver,
  signedIn,
  onUpload,
  onSample,
  onOpenEvents,
}: {
  loading: boolean;
  dragOver: boolean;
  signedIn: boolean;
  onUpload: () => void;
  onSample: () => void;
  onOpenEvents: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-6 py-10 text-center">
      <h1 className="font-display text-[44px] font-semibold leading-[1.05] text-ink sm:text-[56px]">Um design, todos os nomes.</h1>
      <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
        Traga o convite que fez no Canva e a sua lista de convidados. Nós escrevemos o nome de cada pessoa e criamos um PDF para cada
        uma.
      </p>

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
        <span className="mt-1 text-sm text-muted">ou clique para escolher (PDF do Canva, PNG ou JPG)</span>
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

      <ol className="mt-14 grid w-full gap-6 text-left sm:grid-cols-3">
        {[
          ["Coloque os textos", "Clique no convite onde vai o nome, a mesa ou um QR code."],
          ["Junte os convidados", "Importe o Excel ou cole a lista. Cada linha é um convite."],
          ["Gere os convites", "Um PDF por pessoa, prontos para o WhatsApp ou para imprimir."],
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
