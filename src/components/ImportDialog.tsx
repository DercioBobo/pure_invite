"use client";

import { ArrowLeft, Download, FileSpreadsheet } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  applyImport,
  countDuplicates,
  guessHasHeader,
  parseFile,
  parseText,
  planImport,
  type ColumnTarget,
  type GuestList,
  type RawTable,
} from "@/lib/guests";
import Modal from "./Modal";
import { ui } from "./ui";

const PREVIEW_ROWS = 5;

const encode = (t: ColumnTarget) => (t.kind === "existing" ? `e:${t.column}` : t.kind === "new" ? `n:${t.name}` : "skip");
function decode(v: string, header: string): ColumnTarget {
  if (v === "skip") return { kind: "skip" };
  if (v.startsWith("e:")) return { kind: "existing", column: v.slice(2) };
  return { kind: "new", name: v.slice(2) || header };
}

/**
 * Import guests from Excel/CSV or pasted text. Shows a preview first, lets the host
 * choose where each column goes, and adds to the current list unless they choose
 * to replace it. Nothing changes until "Importar".
 */
export default function ImportDialog({
  existing,
  nameColumn,
  initial,
  onImport,
  onTemplate,
  onClose,
}: {
  existing: GuestList | null;
  nameColumn: string | null;
  /** A file already chosen (opens straight on the preview). */
  initial?: { raw: RawTable; source: string } | null;
  onImport: (list: GuestList, summary: { added: number; duplicates: number; replaced: boolean }) => void;
  onTemplate: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [source, setSource] = useState<{ raw: RawTable; name: string } | null>(initial ? { raw: initial.raw, name: initial.source } : null);
  const [hasHeader, setHasHeader] = useState(initial ? guessHasHeader(initial.raw) : false);
  const [overrides, setOverrides] = useState<Record<number, ColumnTarget>>({});
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const hasList = !!existing && existing.rows.length > 0;
  const target = mode === "replace" ? null : existing;

  const plan = useMemo(() => {
    if (!source) return null;
    const p = planImport(source.raw, hasHeader, target, nameColumn);
    return { ...p, targets: p.targets.map((t, i) => overrides[i] ?? t) };
  }, [source, hasHeader, target, nameColumn, overrides]);

  const duplicates = plan && mode === "append" ? countDuplicates(existing, plan, nameColumn) : 0;
  const willAdd = plan ? plan.rows.filter((r) => r.some(Boolean)).length - (skipDuplicates ? duplicates : 0) : 0;
  const allSkipped = plan?.targets.every((t) => t.kind === "skip");

  function readPasted() {
    const raw = parseText(text);
    if (!raw.some((r) => r.some(Boolean))) return setError("Cole pelo menos um nome.");
    setError(null);
    setOverrides({});
    setHasHeader(guessHasHeader(raw));
    setSource({ raw, name: "Lista colada" });
  }

  async function readFile(file: File) {
    try {
      const raw = parseFile(new Uint8Array(await file.arrayBuffer()));
      if (!raw.some((r) => r.some(Boolean))) return setError("Esse ficheiro não tem convidados.");
      setError(null);
      setOverrides({});
      setHasHeader(guessHasHeader(raw));
      setSource({ raw, name: file.name });
    } catch (e) {
      setError((e as Error).message || "Não foi possível ler esse ficheiro.");
    }
  }

  function confirm() {
    if (!plan) return;
    if (mode === "replace" && hasList && !window.confirm(`Substituir os ${existing!.rows.length} convidados atuais pela lista importada?`)) return;
    const result = applyImport(existing, plan, { mode, nameColumn, skipDuplicates });
    onImport(result.list, { added: result.added, duplicates: result.duplicates, replaced: mode === "replace" });
  }

  // ---------------------------------------------------------------- step 1: paste or choose a file
  if (!source || !plan) {
    return (
      <Modal
        title="Importar convidados"
        description="Cole a lista ou escolha um ficheiro. Antes de importar, vê tudo e escolhe onde fica cada coluna."
        onClose={onClose}
        footer={
          <>
            <button className={ui.ghost} onClick={onClose}>
              Cancelar
            </button>
            <button className={ui.primary} disabled={!text.trim()} onClick={readPasted}>
              Continuar
            </button>
          </>
        }
      >
        <textarea
          autoFocus
          aria-label="Lista de convidados"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={9}
          placeholder={"Um nome por linha:\nAna Machava\nJoão e Marta Silva\nFamília Mondlane\n\nOu copie as células do Excel, com os títulos."}
          className="w-full rounded-2xl border border-hairline bg-white p-4 text-[15px] leading-relaxed focus:border-wine focus:outline-none"
        />
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className={ui.secondary} onClick={() => fileRef.current?.click()}>
            <FileSpreadsheet size={16} /> Escolher ficheiro Excel / CSV
          </button>
          <button className={ui.ghost} onClick={onTemplate}>
            <Download size={16} /> Modelo Excel
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.tsv,.xlsx,.xls,.ods"
            className="hidden"
            data-import-file
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void readFile(f);
              e.target.value = "";
            }}
          />
        </div>
      </Modal>
    );
  }

  // ---------------------------------------------------------------- step 2: preview and columns
  const total = plan.rows.length;
  const destOptions = (i: number) => {
    const cols = target?.columns ?? [];
    const takenElsewhere = new Set(plan.targets.flatMap((t, j) => (j !== i && t.kind === "existing" ? [t.column] : [])));
    return (
      <>
        {cols.length > 0 && (
          <optgroup label="Coluna da lista">
            {cols.map((c) => (
              <option key={c} value={`e:${c}`} disabled={takenElsewhere.has(c)}>
                {c}
              </option>
            ))}
          </optgroup>
        )}
        <option value={`n:${plan.headers[i]}`}>Nova coluna «{plan.headers[i]}»</option>
        <option value="skip">Não importar</option>
      </>
    );
  };

  return (
    <Modal
      wide
      title={`Importar ${total} ${total === 1 ? "convidado" : "convidados"}`}
      description={`${source.name === "Lista colada" ? "Da lista colada" : `Do ficheiro ${source.name}`}. Confirme onde fica cada coluna.`}
      onClose={onClose}
      footer={
        <>
          {!initial && (
            <button className={`${ui.ghost} mr-auto`} onClick={() => setSource(null)}>
              <ArrowLeft size={16} /> Voltar
            </button>
          )}
          <button className={ui.ghost} onClick={onClose}>
            Cancelar
          </button>
          <button className={ui.primary} disabled={willAdd <= 0 || allSkipped} onClick={confirm}>
            {mode === "replace" ? `Substituir por ${willAdd} ${willAdd === 1 ? "convidado" : "convidados"}` : `Juntar ${willAdd} ${willAdd === 1 ? "convidado" : "convidados"}`}
          </button>
        </>
      }
    >
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={hasHeader}
          onChange={(e) => {
            setHasHeader(e.target.checked);
            setOverrides({});
          }}
        />
        A primeira linha tem os títulos das colunas
      </label>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-hairline">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-linen/50">
              {plan.headers.map((h, i) => (
                <th key={i} className="min-w-44 border-b border-hairline px-3 py-2.5 align-top font-normal">
                  <span className="block truncate text-xs text-muted" title={h}>
                    {hasHeader ? h : `Coluna ${i + 1}`}
                  </span>
                  <label className="mt-1 block">
                    <span className="sr-only">Destino da coluna {h}</span>
                    <select
                      value={encode(plan.targets[i])}
                      onChange={(e) => setOverrides((o) => ({ ...o, [i]: decode(e.target.value, h) }))}
                      className={`w-full rounded-lg border px-2 py-1.5 text-sm font-medium ${
                        plan.targets[i].kind === "skip" ? "border-hairline bg-white text-muted" : "border-wine/40 bg-wine-soft text-wine"
                      }`}
                    >
                      {destOptions(i)}
                    </select>
                  </label>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plan.rows.slice(0, PREVIEW_ROWS).map((r, ri) => (
              <tr key={ri} className="border-b border-hairline/70 last:border-0">
                {plan.headers.map((_, i) => (
                  <td key={i} className={`max-w-56 truncate px-3 py-2 ${plan.targets[i].kind === "skip" ? "text-muted/60 line-through" : ""}`}>
                    {r[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {total > PREVIEW_ROWS && <p className="bg-linen/30 px-3 py-2 text-xs text-muted">E mais {total - PREVIEW_ROWS}.</p>}
      </div>

      {hasList && (
        <fieldset className="mt-5 space-y-2">
          <legend className="mb-2 text-sm font-semibold">
            A lista atual tem {existing!.rows.length} {existing!.rows.length === 1 ? "convidado" : "convidados"}
          </legend>
          {(
            [
              ["append", "Juntar à lista atual", "Os convidados atuais ficam, com os seus links."],
              ["replace", "Substituir a lista", "Os convidados atuais saem da lista."],
            ] as const
          ).map(([v, title, hint]) => (
            <label
              key={v}
              className={`flex cursor-pointer gap-3 rounded-2xl border p-3 ${mode === v ? "border-wine bg-wine-soft" : "border-hairline"}`}
            >
              <input
                type="radio"
                name="import-mode"
                checked={mode === v}
                onChange={() => {
                  setMode(v);
                  setOverrides({});
                }}
              />
              <span>
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
            </label>
          ))}
          {mode === "append" && duplicates > 0 && (
            <label className="flex items-center gap-2 pt-1 text-sm">
              <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
              Ignorar {duplicates} {duplicates === 1 ? "nome que já está" : "nomes que já estão"} na lista
            </label>
          )}
        </fieldset>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </Modal>
  );
}
