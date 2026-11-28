"use client";

import { useState } from "react";
import { newGuestId, type GuestList } from "@/lib/guests";
import Modal, { btn } from "./Modal";

export function PasteDialog({ onImport, onClose }: { onImport: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  return (
    <Modal
      title="Colar lista de convidados"
      onClose={onClose}
      footer={
        <>
          <button className={btn.ghost} onClick={onClose}>
            Cancelar
          </button>
          <button className={btn.primary} disabled={!text.trim()} onClick={() => onImport(text)}>
            Importar
          </button>
        </>
      }
    >
      <p className="mb-2 text-sm text-stone-600">
        Copie as células do Excel ou Google Sheets (com a linha de títulos, se tiver) e cole aqui. Também pode escrever
        um nome por linha.
      </p>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        placeholder={"Nome\tMesa\nAna Machava\t4\nJoão Silva\t7"}
        className="w-full rounded-lg border border-stone-300 p-3 font-mono text-sm"
      />
    </Modal>
  );
}

const PAGE = 100;

export function GuestTableDialog({
  guests,
  mappedColumns,
  onChange,
  onClose,
}: {
  guests: GuestList;
  /** Columns used by a field: empty cells there are highlighted. */
  mappedColumns: string[];
  onChange: (g: GuestList) => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(guests.rows.length / PAGE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE;

  const setCell = (i: number, col: string, value: string) =>
    onChange({ ...guests, rows: guests.rows.map((r, j) => (j === i ? { ...r, [col]: value } : r)) });
  const removeRow = (i: number) =>
    onChange({ ...guests, rows: guests.rows.filter((_, j) => j !== i), ids: guests.ids.filter((_, j) => j !== i) });
  const addRow = () => {
    onChange({
      ...guests,
      rows: [...guests.rows, Object.fromEntries(guests.columns.map((c) => [c, ""]))],
      ids: [...guests.ids, newGuestId()],
    });
    setPage(Math.floor(guests.rows.length / PAGE));
  };

  return (
    <Modal
      wide
      title={`Lista de convidados (${guests.rows.length})`}
      onClose={onClose}
      footer={
        <>
          <button className={btn.secondary} onClick={addRow}>
            Adicionar convidado
          </button>
          <button className={btn.primary} onClick={onClose}>
            Concluído
          </button>
        </>
      }
    >
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 bg-white">
          <tr>
            <th className="w-10 border-b border-stone-200 py-2 text-left text-xs font-medium text-stone-500">#</th>
            {guests.columns.map((c) => (
              <th key={c} className="border-b border-stone-200 px-1 py-2 text-left text-xs font-medium text-stone-500">
                {c}
                {mappedColumns.includes(c) && <span className="ml-1 text-rose-700">•</span>}
              </th>
            ))}
            <th className="w-8 border-b border-stone-200" />
          </tr>
        </thead>
        <tbody>
          {guests.rows.slice(start, start + PAGE).map((row, k) => {
            const i = start + k;
            return (
              <tr key={i} className="group">
                <td className="py-0.5 text-xs text-stone-400">{i + 1}</td>
                {guests.columns.map((c) => {
                  const empty = mappedColumns.includes(c) && !row[c];
                  return (
                    <td key={c} className="px-1 py-0.5">
                      <input
                        value={row[c] ?? ""}
                        onChange={(e) => setCell(i, c, e.target.value)}
                        className={`w-full rounded border px-2 py-1 ${
                          empty ? "border-amber-400 bg-amber-50" : "border-transparent hover:border-stone-300"
                        } focus:border-rose-500 focus:outline-none`}
                      />
                    </td>
                  );
                })}
                <td>
                  <button
                    onClick={() => removeRow(i)}
                    className="invisible rounded px-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700 group-hover:visible"
                    aria-label={`Apagar linha ${i + 1}`}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button className={btn.ghost} disabled={current === 0} onClick={() => setPage(current - 1)}>
            ‹ Anterior
          </button>
          <span className="text-stone-500">
            Página {current + 1} de {pages}
          </span>
          <button className={btn.ghost} disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            Seguinte ›
          </button>
        </div>
      )}
      <p className="mt-3 text-xs text-stone-500">
        <span className="text-rose-700">•</span> coluna usada num campo. Células a amarelo estão vazias: nesses convites
        o campo não aparece.
      </p>
    </Modal>
  );
}
