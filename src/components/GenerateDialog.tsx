"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { BatchOptions } from "@/lib/generate";
import { fieldShows, fileNames, valuesFor, type GuestList } from "@/lib/guests";
import { LINK_COLUMN } from "@/lib/qr";
import { layoutField } from "@/lib/layout";
import type { Design, Field, FontSet } from "@/lib/types";
import type { GenerateMessage, GenerateRequest } from "@/workers/generate.worker";
import Modal, { btn } from "./Modal";

type Status =
  | { phase: "idle" }
  | { phase: "running"; done: number; total: number }
  | { phase: "done"; url: string; fileName: string; seconds: number }
  | { phase: "error"; message: string };

interface Issue {
  index: number;
  name: string;
  problem: string;
}

export default function GenerateDialog({
  design,
  fields,
  fonts,
  guests,
  prepareRows,
  onShowGuest,
  onClose,
}: {
  design: Design;
  fields: Field[];
  fonts: FontSet;
  guests: GuestList;
  /** Rows to generate (adds each guest's personal link when the design needs it). */
  prepareRows: () => Promise<Record<string, string>[]>;
  onShowGuest: (index: number) => void;
  onClose: () => void;
}) {
  const nameColumn = fields.find((f) => f.column && f.column !== LINK_COLUMN)?.column ?? guests.columns[0] ?? "";
  const [format, setFormat] = useState<BatchOptions["format"]>("zip");
  const [pattern, setPattern] = useState(nameColumn ? `{${nameColumn}}` : "convite-{n}");
  const [status, setStatus] = useState<Status>({ phase: "idle" });
  const workerRef = useRef<Worker | null>(null);
  const urlRef = useRef<string | null>(null);

  // Stop the worker and free the download when the dialog closes.
  useEffect(
    () => () => {
      workerRef.current?.terminate();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const issues = useMemo(() => {
    const list: Issue[] = [];
    const seen = new Map<string, number>();
    const mapped = fields.filter((f) => f.column && f.column !== LINK_COLUMN);
    guests.rows.forEach((row, index) => {
      const name = (nameColumn && row[nameColumn]) || `Convidado ${index + 1}`;
      const values = valuesFor(fields, row);
      for (const f of fields) {
        if (f.kind !== "text" || f.column === LINK_COLUMN || !fieldShows(f, row)) continue; // not on this invite // links are added at generation
        const font = fonts[f.fontId]?.font;
        if (f.column && !values[f.id]) list.push({ index, name, problem: `“${f.label}” está vazio` });
        else if (font && layoutField(font, f, values[f.id]).overflow)
          list.push({ index, name, problem: `“${f.label}” não cabe na caixa` });
      }
      if (mapped.length) {
        const key = mapped.map((f) => values[f.id].toLowerCase()).join("\u0000");
        if (seen.has(key)) list.push({ index, name, problem: `repetido (igual à linha ${seen.get(key)! + 1})` });
        else seen.set(key, index);
      }
    });
    return list;
  }, [fields, fonts, guests, nameColumn]);

  const overflowCount = issues.filter((i) => i.problem.includes("não cabe")).length;
  const examples = useMemo(() => fileNames(pattern, guests.rows.slice(0, 3)), [pattern, guests.rows]);

  async function start() {
    workerRef.current?.terminate();
    setStatus({ phase: "running", done: 0, total: guests.rows.length });
    let rows: Record<string, string>[];
    try {
      rows = await prepareRows();
    } catch (e) {
      setStatus({ phase: "error", message: (e as Error).message });
      return;
    }
    const worker = new Worker(new URL("../workers/generate.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    const t0 = performance.now();
    setStatus({ phase: "running", done: 0, total: guests.rows.length });

    worker.onmessage = (e: MessageEvent<GenerateMessage>) => {
      const msg = e.data;
      if (msg.type === "progress") setStatus({ phase: "running", done: msg.done, total: msg.total });
      else if (msg.type === "error") setStatus({ phase: "error", message: msg.message });
      else {
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const url = URL.createObjectURL(new Blob([msg.bytes.slice()], { type: msg.mime }));
        urlRef.current = url;
        setStatus({ phase: "done", url, fileName: msg.fileName, seconds: (performance.now() - t0) / 1000 });
        // Start the download straight away.
        const a = document.createElement("a");
        a.href = url;
        a.download = msg.fileName;
        a.click();
      }
      if (msg.type !== "progress") {
        worker.terminate();
        workerRef.current = null;
      }
    };
    worker.onerror = (e) => setStatus({ phase: "error", message: e.message || "Falha ao gerar os convites." });

    const usedFonts = [...new Set(fields.map((f) => f.fontId))];
    const request: GenerateRequest = {
      design,
      fields,
      fontBytes: Object.fromEntries(usedFonts.map((id) => [id, fonts[id].bytes])),
      rows,
      options: { format, pattern },
    };
    worker.postMessage(request);
  }

  function cancel() {
    workerRef.current?.terminate();
    workerRef.current = null;
    setStatus({ phase: "idle" });
  }

  const running = status.phase === "running";
  const radio = (value: BatchOptions["format"], title: string, hint: string) => (
    <label
      className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${format === value ? "border-wine bg-wine-soft" : "border-hairline"}`}
    >
      <input type="radio" checked={format === value} onChange={() => setFormat(value)} disabled={running} />
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
    </label>
  );

  return (
    <Modal
      title={`Gerar ${guests.rows.length} convites`}
      onClose={onClose}
      footer={
        running ? (
          <button className={btn.secondary} onClick={cancel}>
            Cancelar
          </button>
        ) : (
          <>
            <button className={btn.ghost} onClick={onClose}>
              Fechar
            </button>
            <button className={btn.primary} onClick={start}>
              {status.phase === "done" ? "Gerar de novo" : "Gerar"}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {issues.length > 0 && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">
              {overflowCount > 0
                ? `${overflowCount} ${overflowCount === 1 ? "texto não cabe" : "textos não cabem"} na caixa.`
                : `Há ${issues.length} ${issues.length === 1 ? "aviso" : "avisos"} na lista.`}{" "}
              Pode gerar na mesma.
            </p>
            <ul className="mt-2 max-h-32 space-y-1 overflow-auto">
              {issues.slice(0, 50).map((i, n) => (
                <li key={n} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    {i.index + 1}. {i.name}: {i.problem}
                  </span>
                  <button className="shrink-0 underline" onClick={() => onShowGuest(i.index)}>
                    ver
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-2">
          {radio("zip", "Um PDF por convidado (ZIP)", "Para enviar no WhatsApp ou por email, um a um.")}
          {radio("combined", "Um só PDF com todos", "Uma página por convidado, para imprimir de uma vez.")}
        </div>

        {format === "zip" && (
          <div>
            <label className="block text-xs text-muted" htmlFor="pattern">
              Nome dos ficheiros
            </label>
            <input
              id="pattern"
              value={pattern}
              disabled={running}
              onChange={(e) => setPattern(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hairline px-2.5 py-1.5 font-mono text-sm"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {[...guests.columns, "n"].map((c) => (
                <button
                  key={c}
                  disabled={running}
                  onClick={() => setPattern((p) => `${p}${p && !p.endsWith(" ") ? " " : ""}{${c}}`)}
                  className="rounded-md bg-linen px-2 py-0.5 text-xs text-ink/80 hover:bg-linen"
                >
                  {c === "n" ? "nº" : c}
                </button>
              ))}
            </div>
            <p className="mt-1.5 truncate text-xs text-muted">Exemplo: {examples.join(", ")}</p>
          </div>
        )}

        {status.phase === "running" && (
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-linen">
              <div
                className="h-full bg-wine transition-[width]"
                style={{ width: `${(status.done / status.total) * 100}%` }}
              />
            </div>
            <p className="mt-1 text-sm text-muted">
              A gerar… {status.done} de {status.total}
            </p>
          </div>
        )}
        {status.phase === "done" && (
          <p className="text-sm text-emerald-800">
            Pronto em {status.seconds.toFixed(1)} s.{" "}
            <a href={status.url} download={status.fileName} className="font-medium underline">
              Descarregar {status.fileName}
            </a>
          </p>
        )}
        {status.phase === "error" && <p className="text-sm text-danger">{status.message}</p>}
      </div>
    </Modal>
  );
}
