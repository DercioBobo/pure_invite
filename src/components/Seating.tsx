"use client";

import { FileDown, FileSpreadsheet, LoaderCircle, Plus } from "lucide-react";
import { useState } from "react";
import { loadFont } from "@/lib/fonts";
import type { GuestList } from "@/lib/guests";
import { groupByTable, peopleIn, seatingPdf, seatingWorkbook, type SeatingLayout, type TableGroup } from "@/lib/seating";
import { downloadBytes, XLSX_MIME } from "@/lib/template";
import Modal from "./Modal";
import { ui } from "./ui";

const SHOWN = 8;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The list seen by table: one place card per table. Clicking a table opens the list filtered by it. */
export function TablesView({
  list,
  nameColumn,
  column,
  planTables = [],
  onOpenTable,
  onAddColumn,
}: {
  list: GuestList;
  nameColumn: string;
  column: string | null;
  /** Tables on the room plan: shown here even while nobody sits there. */
  planTables?: (string | undefined)[];
  onOpenTable: (key: string) => void;
  onAddColumn: () => void;
}) {
  if (!column) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <p className="font-display text-[26px] font-semibold">Ainda não há coluna para a mesa</p>
        <p className={`${ui.hint} mt-2`}>Acrescente a coluna «Mesa» e escreva a mesa de cada convidado. Depois vê aqui quem fica em cada mesa.</p>
        <button onClick={onAddColumn} className={`${ui.primary} mt-5`}>
          <Plus size={16} /> Acrescentar coluna Mesa
        </button>
      </div>
    );
  }

  const groups = groupByTable(list, column, planTables);
  const tables = groups.filter((g) => g.key !== "");
  const without = groups.find((g) => g.key === "");

  if (tables.length === 0) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <p className="font-display text-[26px] font-semibold">Ainda ninguém tem mesa</p>
        <p className={`${ui.hint} mt-2`}>
          Na Lista, escreva o número ou o nome da mesa na coluna «{column}». Também pode selecionar vários convidados e usar «Pôr na mesa».
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <p className="text-sm text-muted" data-tables-summary>
        {(() => {
          const seated = tables.flatMap((g) => g.rows);
          const people = peopleIn(list, seated, nameColumn);
          return people === null
            ? `${plural(seated.length, "convidado", "convidados")} em ${plural(tables.length, "mesa", "mesas")}.`
            : `${plural(seated.length, "convite", "convites")} (${plural(people, "pessoa", "pessoas")}) em ${plural(tables.length, "mesa", "mesas")}.`;
        })()}
        {without && (
          <>
            {" "}
            <button onClick={() => onOpenTable("")} className="font-medium text-wine underline-offset-2 hover:underline">
              {without.rows.length} ainda sem mesa
            </button>
            .
          </>
        )}
      </p>
      <ul className="mt-4 grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
        {groups.map((g) => (
          <li key={g.key}>
            <TableCard group={g} list={list} nameColumn={nameColumn} onOpen={() => onOpenTable(g.key)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function TableCard({ group, list, nameColumn, onOpen }: { group: TableGroup; list: GuestList; nameColumn: string; onOpen: () => void }) {
  const names = group.rows.map((i) => list.rows[i][nameColumn] || "Sem nome");
  const people = peopleIn(list, group.rows, nameColumn);
  const none = group.key === "";
  return (
    <button
      onClick={onOpen}
      data-table-card={group.label}
      aria-label={`${group.label}, ${plural(names.length, "convidado", "convidados")}`}
      className={`flex h-full w-full flex-col rounded-2xl border bg-white p-4 text-left transition-colors hover:border-wine/50 ${
        none ? "border-dashed border-hairline bg-paper" : "border-hairline"
      }`}
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className={`truncate font-display text-[22px] font-semibold [font-variant-numeric:lining-nums] ${none ? "text-muted" : "text-wine"}`}>{group.label}</span>
        <span className="shrink-0 text-sm tabular-nums text-muted" data-table-people={people ?? undefined}>
          {people === null ? names.length : plural(people, "pessoa", "pessoas")}
        </span>
      </span>
      <span className="mt-2 block border-t border-hairline pt-2">
        {names.slice(0, SHOWN).map((n, k) => (
          <span key={k} className="block truncate py-0.5 text-[14px] text-ink">
            {n}
          </span>
        ))}
        {names.length > SHOWN && <span className="block pt-1 text-[13px] text-muted">e mais {names.length - SHOWN}</span>}
        {names.length === 0 && <span className="block py-0.5 text-[13px] text-muted">Ainda ninguém. Clique para pôr convidados.</span>}
      </span>
    </button>
  );
}

const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Convite";

/** Print or export the table plan: PDF (a list by table, or a card per table) or Excel. */
export function SeatingDialog({
  list,
  nameColumn,
  column,
  title,
  onClose,
}: {
  list: GuestList;
  nameColumn: string;
  column: string;
  title: string;
  onClose: () => void;
}) {
  const [layout, setLayout] = useState<SeatingLayout>("list");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = groupByTable(list, column);
  const tables = groups.filter((g) => g.key !== "").length;
  const without = groups.find((g) => g.key === "")?.rows.length ?? 0;

  async function pdf() {
    setBusy(true);
    setError(null);
    try {
      const [heading, body] = await Promise.all([loadFont("prata"), loadFont("lato")]);
      const bytes = await seatingPdf(list, nameColumn, column, { layout, title, fonts: { heading: heading.bytes, body: body.bytes } });
      downloadBytes(bytes, `${fileSafe(title)} - ${layout === "cards" ? "Cartões das mesas" : "Plano de mesas"}.pdf`, "application/pdf");
      onClose();
    } catch (e) {
      setError((e as Error).message || "Não foi possível criar o PDF.");
    } finally {
      setBusy(false);
    }
  }

  function excel() {
    downloadBytes(seatingWorkbook(list, nameColumn, column), `${fileSafe(title)} - Convidados por mesa.xlsx`, XLSX_MIME);
    onClose();
  }

  const options: [SeatingLayout, string, string][] = [
    ["list", "Lista por mesa", "Todas as mesas com os seus convidados, em folhas A4. Para os organizadores e o local da festa."],
    ["cards", "Um cartão por mesa", "Uma folha A5 por mesa, com o nome da mesa em grande e os convidados. Para pôr em cima da mesa."],
  ];

  return (
    <Modal
      title="Imprimir ou exportar as mesas"
      description={`${plural(list.rows.length, "convidado", "convidados")} em ${plural(tables, "mesa", "mesas")}, por ordem de mesa e de nome.`}
      onClose={onClose}
      footer={
        <>
          <button className={`${ui.ghost} mr-auto`} onClick={excel}>
            <FileSpreadsheet size={16} /> Exportar Excel
          </button>
          <button className={ui.ghost} onClick={onClose}>
            Cancelar
          </button>
          <button className={ui.primary} onClick={pdf} disabled={busy || (layout === "cards" && tables === 0)}>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <FileDown size={16} />} Descarregar PDF
          </button>
        </>
      }
    >
      <fieldset className="space-y-2">
        <legend className="sr-only">Formato do PDF</legend>
        {options.map(([v, name, hint]) => (
          <label key={v} className={`flex cursor-pointer gap-3 rounded-2xl border p-3.5 ${layout === v ? "border-wine bg-wine-soft" : "border-hairline"}`}>
            <input type="radio" name="seating-layout" checked={layout === v} onChange={() => setLayout(v)} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{name}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {without > 0 && (
        <p className="mt-3 text-sm text-muted">
          {plural(without, "convidado ainda não tem", "convidados ainda não têm")} mesa.{" "}
          {layout === "list" ? "Aparecem no fim, em «Sem mesa»." : "Ficam de fora dos cartões."}
        </p>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </Modal>
  );
}
