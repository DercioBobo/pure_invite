"use client";

import { Armchair, Eye, ListFilter, MoreHorizontal, Plus, Printer, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { newGuestId, normalize, parseDelimited, seatsColumn, type GuestList } from "@/lib/guests";
import { inferSeats } from "@/lib/people";
import { groupByTable, peopleIn, TABLE_COLUMN, tableCellValue, tableColumn, tableKey, tableLabel as tableLabelOf } from "@/lib/seating";
import { isHostTable, isTable, tableGeometry, type FloorPlan } from "@/lib/floorplan";
import { seatsFor } from "@/lib/people";
import { TablePicker, type TableOption } from "./TablePicker";
import FloorPlanView from "./FloorPlan";
import { SeatingDialog, TablesView } from "./Seating";
import { Menu, MenuItem, Segmented, ui } from "./ui";

const ROW_H = 44;
const OVERSCAN = 12;
const NEW_ROW = -1;

type Focus = { row: number; col: number; caretEnd?: boolean } | null;

/**
 * The guest list as a calm spreadsheet: type in any cell, Enter goes to the next row,
 * the last row is always empty for the next guest, pasting several lines fills the
 * rows below. Only the visible rows are drawn, so it stays fast with thousands.
 */
export default function GuestsTable({
  guests,
  nameColumn,
  usedColumns,
  previewIndex,
  onChange,
  onRenameColumn,
  onDeleteColumn,
  onPreview,
  onImport,
  title,
  floorPlan,
  onFloorPlanChange,
}: {
  /** The invitation's name, used as the title of the printed table plan. */
  title: string;
  guests: GuestList | null;
  nameColumn: string;
  /** Columns shown on the invitation (tagged in the header). */
  usedColumns: string[];
  previewIndex: number | null;
  onChange: (list: GuestList | null) => void;
  onRenameColumn: (from: string, to: string) => void;
  onDeleteColumn: (column: string) => void;
  onPreview: (index: number) => void;
  onImport: () => void;
  floorPlan: FloorPlan | null;
  onFloorPlanChange: (plan: FloorPlan | null) => void;
}) {
  const list: GuestList = guests ?? { columns: [nameColumn || "Nome", TABLE_COLUMN], rows: [], ids: [] };
  const cols = list.columns;
  const tableCol = tableColumn(cols);
  const seatsCol = seatsColumn(cols);
  const [view, setView] = useState<"list" | "tables" | "plan">("list");
  /** Show only one table (its key; "" = guests without a table). */
  const [tableFilter, setTableFilter] = useState<{ key: string; label: string; value: string } | null>(null);
  const [seating, setSeating] = useState(false);
  const [assign, setAssign] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<{ col: string; value: string } | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 600 });
  const scroller = useRef<HTMLDivElement>(null);

  // Rows matching the search, as indexes into the full list.
  const q = normalize(query.trim());
  const filter = tableCol && tableFilter ? tableFilter.key : null;
  const visible = useMemo(
    () =>
      list.rows
        .map((_, i) => i)
        .filter(
          (i) =>
            (filter === null || tableKey(list.rows[i][tableCol!]) === filter) &&
            (!q || cols.some((c) => normalize(list.rows[i][c] ?? "").includes(q))),
        ),
    [list.rows, cols, q, filter, tableCol],
  );
  /** Tables drawn on the room plan count as tables even before anyone sits there. */
  // The hosts' table (mesa de honra) needs no guests, so it is not offered as an empty table.
  const planTables = useMemo(() => (floorPlan?.items ?? []).filter((i) => isTable(i.kind) && !isHostTable(i)).map((i) => i.table), [floorPlan]);
  const groups = useMemo(() => groupByTable(guests, tableCol, planTables), [guests, tableCol, planTables]);
  /** Every table with who is there and, when it is on the room plan, its places. */
  const tableOptions = useMemo<TableOption[]>(() => {
    const places = new Map<string, number>();
    for (const i of floorPlan?.items ?? []) {
      if (isTable(i.kind)) places.set(tableKey(i.table), (places.get(tableKey(i.table)) ?? 0) + tableGeometry(i).chairs.length);
    }
    return groups
      .filter((g) => g.key !== "")
      .map((g) => ({ key: g.key, value: g.value, label: g.label, people: (guests && peopleIn(guests, g.rows, nameColumn)) ?? g.rows.length, seats: places.get(g.key) ?? null }));
  }, [groups, floorPlan, guests, nameColumn]);
  /** People an invite brings (1 when the list has no «Nr de convidados» column). */
  const peopleOf = (i: number) => (seatsCol ? seatsFor(list.rows[i], seatsCol, nameColumn) : 1);
  const filterLabel = filter === null ? null : (tableFilter?.label ?? "");
  /** The cell value new guests get while one table is shown. */
  const filterValue = filter ? (tableFilter?.value ?? "") : "";

  function showTable(key: string | null) {
    const g = groups.find((x) => x.key === key);
    if (key === "") setTableFilter({ key: "", label: "Sem mesa", value: "" });
    else if (key === null || !g || !tableCol) setTableFilter(null);
    else setTableFilter({ key, label: g.label, value: g.value });
    setSelected(new Set());
    setView("list");
  }

  /** Puts the selected guests at one table. */
  function assignTable(value: string) {
    let col = tableCol;
    let base = list;
    if (!col) {
      col = TABLE_COLUMN;
      base = { ...list, columns: [...cols, col], rows: list.rows.map((r) => ({ ...r, [col!]: "" })) };
    }
    const v = tableCellValue(value);
    const n = selected.size;
    onChange({ ...base, rows: base.rows.map((r, i) => (selected.has(base.ids[i]) ? { ...r, [col!]: v } : r)) });
    setSelected(new Set());
    setAssign(null);
    setStatus(`${n} ${n === 1 ? "convidado" : "convidados"} ${v ? `na ${tableLabelOf(v)}` : "sem mesa"}.`);
  }

  // Windowing: only rows in view (plus a margin) are rendered.
  const first = Math.max(0, Math.floor(scroll.top / ROW_H) - OVERSCAN);
  const last = Math.min(visible.length, Math.ceil((scroll.top + scroll.height) / ROW_H) + OVERSCAN);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScroll({ top: el.scrollTop, height: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Move focus to a cell, scrolling it into view first if needed.
  useLayoutEffect(() => {
    if (!focus) return;
    const el = scroller.current;
    if (el && focus.row !== NEW_ROW) {
      const pos = visible.indexOf(focus.row);
      if (pos >= 0) {
        const top = pos * ROW_H;
        if (top < el.scrollTop) el.scrollTop = top;
        else if (top + ROW_H * 2 > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW_H * 2 - el.clientHeight;
      }
    } else if (el && focus.row === NEW_ROW) {
      el.scrollTop = el.scrollHeight;
    }
    const id = requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-cell="${focus.row}:${focus.col}"]`);
      if (input) {
        input.focus();
        if (focus.caretEnd) input.setSelectionRange(input.value.length, input.value.length);
        setFocus(null);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [focus, visible]);

  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), 3000);
    return () => clearTimeout(t);
  }, [status]);

  // ---------------------------------------------------------------- edits
  /** A new row; while one table is shown, new guests go to that table. */
  const blank = (): Record<string, string> => ({
    ...Object.fromEntries(cols.map((c) => [c, ""])),
    ...(tableCol && filterValue ? { [tableCol]: filterValue } : {}),
  });

  const setCell = (row: number, col: string, value: string) =>
    onChange({ ...list, rows: list.rows.map((r, i) => (i === row ? { ...r, [col]: value } : r)) });

  function addRow(col: string, value: string) {
    onChange({ ...list, rows: [...list.rows, { ...blank(), [col]: value }], ids: [...list.ids, newGuestId()] });
    setFocus({ row: list.rows.length, col: cols.indexOf(col), caretEnd: true });
  }

  function removeRows(ids: Set<string>) {
    const keep = list.ids.map((id, i) => (ids.has(id) ? -1 : i)).filter((i) => i >= 0);
    if (keep.length === 0) onChange(null);
    else onChange({ ...list, rows: keep.map((i) => list.rows[i]), ids: keep.map((i) => list.ids[i]) });
    setSelected(new Set());
  }

  /** Several lines (or Excel cells) pasted into a cell fill the rows below and the columns to the right. */
  function pasteBlock(row: number, colIndex: number, text: string) {
    const block = (text.includes("\t") ? parseDelimited(text, "\t") : text.split(/\r?\n/).map((l) => [l.trim()])).filter((r) =>
      r.some((c) => c !== ""),
    );
    if (block.length === 0) return;
    const rows = list.rows.map((r) => ({ ...r }));
    const ids = [...list.ids];
    const start = row === NEW_ROW ? rows.length : row;
    let ignored = 0;
    block.forEach((cells, k) => {
      const at = start + k;
      if (at >= rows.length) {
        rows.push(blank());
        ids.push(newGuestId());
      }
      cells.forEach((value, j) => {
        const c = cols[colIndex + j];
        if (c) rows[at][c] = value;
        else if (value) ignored++;
      });
    });
    onChange({ ...list, rows, ids });
    setStatus(
      `${block.length} ${block.length === 1 ? "linha colada" : "linhas coladas"}.${ignored ? " Algumas colunas ficaram de fora: acrescente colunas e cole de novo." : ""}`,
    );
  }

  function addColumn() {
    let name = "Nova coluna";
    for (let n = 2; cols.includes(name); n++) name = `Nova coluna ${n}`;
    onChange({ ...list, columns: [...cols, name], rows: list.rows.map((r) => ({ ...r, [name]: "" })) });
    setRenaming({ col: name, value: name });
  }

  function commitRename() {
    if (!renaming) return;
    const to = renaming.value.replace(/\s+/g, " ").trim();
    if (to && to !== renaming.col) {
      if (cols.includes(to)) setStatus(`Já existe uma coluna «${to}».`);
      else onRenameColumn(renaming.col, to);
    }
    setRenaming(null);
  }

  function onCellKey(e: React.KeyboardEvent<HTMLInputElement>, row: number, colIndex: number) {
    const pos = row === NEW_ROW ? visible.length : visible.indexOf(row);
    if (e.key === "Enter" || e.key === "ArrowDown") {
      if (row === NEW_ROW) return;
      e.preventDefault();
      const next = visible[pos + 1];
      setFocus({ row: next ?? NEW_ROW, col: colIndex });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = visible[pos - 1];
      if (prev !== undefined) setFocus({ row: prev, col: colIndex });
    } else if (e.key === "Escape") {
      (e.target as HTMLInputElement).blur();
    }
  }

  const allVisibleSelected = visible.length > 0 && visible.every((i) => selected.has(list.ids[i]));
  const gridCols = `44px 52px ${cols.map((c) => (c === nameColumn ? "minmax(240px,2fr)" : "minmax(160px,1fr)")).join(" ")} 120px`;
  const cell = "h-full w-full bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-muted/50 focus:bg-white focus:shadow-[inset_0_0_0_2px_var(--color-wine)]";

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-hairline bg-paper px-5 py-3">
        <div className="w-64">
          <Segmented
            label="Mostrar"
            value={view}
            onChange={(v) => {
              setView(v);
              setSelected(new Set());
            }}
            options={[
              { value: "list", label: "Lista" },
              { value: "tables", label: "Mesas" },
              { value: "plan", label: "Planta" },
            ]}
          />
        </div>
        {view === "list" && (
          <>
            <label className="relative w-64">
              <span className="sr-only">Procurar na lista</span>
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar na lista" className={`${ui.input} pl-9`} />
            </label>
            {tableCol && groups.length > 0 && (
              <label className="relative">
                <span className="sr-only">Filtrar por mesa</span>
                <ListFilter size={15} className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${filter !== null ? "text-wine" : "text-muted"}`} />
                <select
                  value={filter ?? "*"}
                  onChange={(e) => showTable(e.target.value === "*" ? null : e.target.value)}
                  className={`${ui.input} w-auto max-w-56 pl-9 pr-8 ${filter !== null ? "border-wine/50 bg-wine-soft font-medium text-wine" : ""}`}
                >
                  <option value="*">Todas as mesas</option>
                  {filter !== null && !groups.some((g) => g.key === filter) && <option value={filter}>{filterLabel} (0)</option>}
                  {groups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label} ({g.rows.length})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <span className="text-sm text-muted" data-table-count={list.rows.length}>
              {q || filter !== null ? `${visible.length} de ${list.rows.length}` : `${list.rows.length} ${list.rows.length === 1 ? "convidado" : "convidados"}`}
            </span>
          </>
        )}
        {view === "list" && selected.size > 0 && (
          <>
            {assign === null ? (
              <button onClick={() => setAssign(filterValue)} className={ui.secondary}>
                <Armchair size={16} /> Pôr na mesa
              </button>
            ) : (
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  assignTable(assign);
                }}
              >
                <TablePicker
                  value={assign}
                  onChange={setAssign}
                  onPick={(v) => assignTable(v)}
                  options={tableOptions}
                  need={list.rows.reduce((n, r, i) => (selected.has(list.ids[i]) ? n + peopleOf(i) : n), 0)}
                  openOnFocus
                  inputProps={{
                    autoFocus: true,
                    "aria-label": "Mesa para os convidados selecionados",
                    placeholder: "Ex.: 4",
                    className: `${ui.input} w-28`,
                    onKeyDown: (e) => e.key === "Escape" && setAssign(null),
                  }}
                />
                <button type="submit" className={ui.primary}>
                  Pôr {selected.size} na mesa
                </button>
                <button type="button" onClick={() => setAssign(null)} className={`${ui.icon} h-9 w-9`} aria-label="Cancelar">
                  <X size={16} />
                </button>
              </form>
            )}
            <button
              onClick={() => window.confirm(`Apagar ${selected.size} ${selected.size === 1 ? "convidado" : "convidados"}?`) && removeRows(selected)}
              className={`${ui.secondary} border-danger/30 text-danger hover:border-danger/50`}
            >
              <Trash2 size={16} /> Apagar {selected.size}
            </button>
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {tableCol && list.rows.length > 0 && view !== "plan" && (
            <button onClick={() => setSeating(true)} className={ui.ghost}>
              <Printer size={16} /> Imprimir mesas
            </button>
          )}
          {view === "list" && (
            <button onClick={addColumn} className={ui.ghost} aria-label="Adicionar coluna">
              <Plus size={16} /> Coluna
            </button>
          )}
          <button onClick={onImport} className={ui.secondary}>
            <Upload size={16} /> Importar convidados
          </button>
        </div>
      </div>

      {view === "list" && filter !== null && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-wine/15 bg-wine-soft/60 px-5 py-2 text-sm" data-table-filter={filterLabel}>
          <span className="font-semibold text-wine">{filterLabel}</span>
          <span className="text-ink/75">
            {visible.length} {visible.length === 1 ? "convidado" : "convidados"}.
            {filter !== "" && " Os nomes que escrever na última linha ficam nesta mesa."}
          </span>
          <button onClick={() => showTable(null)} className="ml-auto font-medium text-wine underline-offset-2 hover:underline">
            Mostrar todas as mesas
          </button>
        </div>
      )}

      {view === "tables" && (
        <div className="min-h-0 flex-1 overflow-auto bg-linen/40">
          <TablesView
            list={list}
            nameColumn={nameColumn}
            column={tableCol}
            planTables={planTables}
            onOpenTable={(key) => showTable(key)}
            onAddColumn={() => onChange({ ...list, columns: [...cols, TABLE_COLUMN], rows: list.rows.map((r) => ({ ...r, [TABLE_COLUMN]: "" })) })}
          />
        </div>
      )}

      {view === "plan" && (
        <div className="min-h-0 flex-1" data-floor-plan>
          <FloorPlanView
            plan={floorPlan}
            onChange={onFloorPlanChange}
            list={list}
            nameColumn={nameColumn}
            tableCol={tableCol}
            title={title}
            onGuestsChange={onChange}
            onOpenTable={(key) => showTable(key)}
          />
        </div>
      )}

      {seating && tableCol && (
        <SeatingDialog list={list} nameColumn={nameColumn} column={tableCol} title={title} onClose={() => setSeating(false)} />
      )}

      {/* Grid */}
      <div
        ref={scroller}
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, height: e.currentTarget.clientHeight })}
        className={`relative min-h-0 flex-1 overflow-auto bg-white ${view === "list" ? "" : "hidden"}`}
        role="grid"
        aria-label="Lista de convidados"
        aria-rowcount={list.rows.length + 2}
      >
        <div style={{ minWidth: 44 + 52 + cols.length * 180 + 120 }}>
          {/* Header */}
          <div role="row" className="sticky top-0 z-10 grid h-11 border-b border-hairline bg-linen/80 text-[13px] backdrop-blur" style={{ gridTemplateColumns: gridCols }}>
            <span className="flex items-center justify-center">
              <input
                type="checkbox"
                aria-label="Selecionar todos"
                checked={allVisibleSelected}
                onChange={(e) => setSelected(e.target.checked ? new Set(visible.map((i) => list.ids[i])) : new Set())}
              />
            </span>
            <span className="flex items-center px-2 text-muted">#</span>
            {cols.map((c) => (
              <div key={c} role="columnheader" className="group flex min-w-0 items-center gap-1 border-l border-hairline/70 pl-3 pr-1">
                {renaming?.col === c ? (
                  <input
                    autoFocus
                    aria-label="Nome da coluna"
                    value={renaming.value}
                    onChange={(e) => setRenaming({ col: c, value: e.target.value })}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    onFocus={(e) => e.target.select()}
                    className="w-full rounded-md border border-wine bg-white px-2 py-1 text-[13px] font-semibold outline-none"
                  />
                ) : (
                  <>
                    <button
                      onClick={() => setRenaming({ col: c, value: c })}
                      title="Mudar o nome da coluna"
                      className="min-w-0 truncate rounded-md px-1 py-1 text-left font-semibold text-ink hover:bg-white/80"
                    >
                      {c}
                    </button>
                    {usedColumns.includes(c) && (
                      <span className="shrink-0 rounded-full bg-wine-soft px-2 py-0.5 text-[11px] font-medium text-wine" title="Aparece no convite">
                        no convite
                      </span>
                    )}
                    <span className="ml-auto opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                      <Menu label={`Opções da coluna ${c}`} triggerProps={{ className: `${ui.icon} h-7 w-7` }} trigger={<MoreHorizontal size={16} />}>
                        {(close) => (
                          <>
                            <MenuItem onClick={() => (close(), setRenaming({ col: c, value: c }))}>Mudar o nome</MenuItem>
                            <MenuItem
                              danger
                              onClick={() => {
                                close();
                                if (cols.length === 1) return setStatus("A lista precisa de pelo menos uma coluna.");
                                const used = usedColumns.includes(c) ? " Esta coluna aparece no convite; esse texto deixa de a usar." : "";
                                if (window.confirm(`Apagar a coluna «${c}» e os seus valores?${used}`)) onDeleteColumn(c);
                              }}
                            >
                              Apagar coluna
                            </MenuItem>
                          </>
                        )}
                      </Menu>
                    </span>
                  </>
                )}
              </div>
            ))}
            <span className="border-l border-hairline/70" />
          </div>

          {/* Rows (windowed) */}
          <div style={{ height: visible.length * ROW_H, position: "relative" }}>
            {visible.slice(first, last).map((i, k) => {
              const id = list.ids[i];
              const row = list.rows[i];
              const isPreview = i === previewIndex;
              return (
                <div
                  key={id}
                  role="row"
                  data-row={row[nameColumn] ?? ""}
                  className={`group absolute left-0 right-0 grid border-b border-hairline/60 ${selected.has(id) ? "bg-wine-soft/60" : isPreview ? "bg-linen/50" : "hover:bg-linen/30"}`}
                  style={{ top: (first + k) * ROW_H, height: ROW_H, gridTemplateColumns: gridCols }}
                >
                  <span className="flex items-center justify-center">
                    <input
                      type="checkbox"
                      aria-label={`Selecionar ${row[nameColumn] || `linha ${i + 1}`}`}
                      checked={selected.has(id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(id);
                        else next.delete(id);
                        setSelected(next);
                      }}
                    />
                  </span>
                  <span className="flex items-center px-2 text-xs tabular-nums text-muted">{i + 1}</span>
                  {cols.map((c, ci) => (
                    <div key={c} role="gridcell" className="relative border-l border-hairline/50">
                      {c === tableCol && (row[c] ?? "").trim() && filter === null && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => showTable(tableKey(row[c]))}
                          className="absolute right-1.5 top-1/2 z-[1] flex h-7 -translate-y-1/2 items-center gap-1 rounded-lg bg-wine-soft px-2 text-[12px] font-medium text-wine opacity-0 transition-opacity hover:bg-wine hover:text-white group-hover:opacity-100"
                          aria-label={`Ver a ${tableLabelOf(row[c])}`}
                          title={`Ver só a ${tableLabelOf(row[c])}`}
                        >
                          <ListFilter size={13} /> Ver mesa
                        </button>
                      )}
                      {c === tableCol ? (
                        <TablePicker
                          value={row[c] ?? ""}
                          onChange={(v) => setCell(i, c, v)}
                          onPick={(v) => setCell(i, c, v)}
                          options={tableOptions}
                          need={peopleOf(i)}
                          current={tableKey(row[c])}
                          inputProps={{
                            "data-cell": `${i}:${ci}`,
                            spellCheck: false,
                            "aria-label": `${c}, linha ${i + 1}`,
                            onKeyDown: (e) => onCellKey(e, i, ci),
                            onPaste: (e) => {
                              const t = e.clipboardData.getData("text/plain");
                              if (/[\n\t]/.test(t.trim())) {
                                e.preventDefault();
                                pasteBlock(i, ci, t);
                              }
                            },
                            className: cell,
                          }}
                        />
                      ) : (
                        <input
                          data-cell={`${i}:${ci}`}
                          autoComplete="off"
                          spellCheck={false}
                          aria-label={`${c}, linha ${i + 1}`}
                          value={row[c] ?? ""}
                          onChange={(e) => setCell(i, c, c === seatsCol ? e.target.value.replace(/\D/g, "").slice(0, 2) : e.target.value)}
                          {...(c === seatsCol
                            ? {
                                inputMode: "numeric" as const,
                                placeholder: String(inferSeats(row[nameColumn])),
                                title: (row[c] ?? "") ? undefined : `Pelo nome: ${inferSeats(row[nameColumn])}. Escreva um número para mudar.`,
                                "data-seats-guess": (row[c] ?? "") ? undefined : inferSeats(row[nameColumn]),
                              }
                            : {})}
                          onKeyDown={(e) => onCellKey(e, i, ci)}
                          onPaste={(e) => {
                            const t = e.clipboardData.getData("text/plain");
                            if (/[\n\t]/.test(t.trim())) {
                              e.preventDefault();
                              pasteBlock(i, ci, t);
                            }
                          }}
                          className={`${cell} ${c === nameColumn ? "font-medium" : ""} ${c === seatsCol ? "tabular-nums placeholder:text-muted/60" : ""}`}
                        />
                      )}
                    </div>
                  ))}
                  <span className="flex items-center justify-end gap-0.5 border-l border-hairline/50 pr-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                    <button onClick={() => onPreview(i)} className={`${ui.icon} h-8 w-8`} aria-label={`Ver o convite de ${row[nameColumn] || `linha ${i + 1}`}`} title="Ver o convite">
                      <Eye size={16} />
                    </button>
                    <button
                      onClick={() => removeRows(new Set([id]))}
                      className={`${ui.icon} h-8 w-8 hover:bg-danger/10 hover:text-danger`}
                      aria-label={`Remover ${row[nameColumn] || `linha ${i + 1}`}`}
                      title="Remover"
                    >
                      <X size={16} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Always one empty row at the end: type to add the next guest. */}
          {!q && (
            <div role="row" className="grid border-b border-hairline/60 bg-paper" style={{ height: ROW_H, gridTemplateColumns: gridCols }}>
              <span className="flex items-center justify-center text-muted">
                <Plus size={14} />
              </span>
              <span />
              {cols.map((c, ci) => (
                <div key={c} className="border-l border-hairline/50">
                  <input
                    data-cell={`${NEW_ROW}:${ci}`}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={ci === 0 || c === nameColumn ? "Novo convidado" : `${c}, novo convidado`}
                    value=""
                    placeholder={
                      c === nameColumn
                        ? filterValue
                          ? `Escreva um nome para a ${filterLabel}`
                          : list.rows.length
                            ? "Escreva o próximo nome"
                            : "Escreva o primeiro nome"
                        : c === tableCol && filterValue
                          ? filterValue
                          : ""
                    }
                    onChange={(e) => e.target.value && addRow(c, e.target.value)}
                    onKeyDown={(e) => onCellKey(e, NEW_ROW, ci)}
                    onPaste={(e) => {
                      e.preventDefault();
                      pasteBlock(NEW_ROW, ci, e.clipboardData.getData("text/plain"));
                    }}
                    className={`${cell} ${c === nameColumn ? "font-medium" : ""}`}
                  />
                </div>
              ))}
              <span />
            </div>
          )}

          {list.rows.length === 0 && (
            <div className="mx-auto max-w-md px-6 py-14 text-center">
              <p className="font-display text-[26px] font-semibold">A sua lista começa aqui</p>
              <p className={`${ui.hint} mt-2`}>
                Escreva um nome na linha acima e prima Enter para o seguinte. Também pode colar vários nomes de uma vez, ou importar do Excel.
              </p>
              <button onClick={onImport} className={`${ui.secondary} mt-5`}>
                <Upload size={16} /> Importar convidados
              </button>
            </div>
          )}
          {q && visible.length === 0 && <p className="px-6 py-10 text-center text-sm text-muted">Nenhum convidado com «{query}».</p>}
        </div>
      </div>

      {status && (
        <div role="status" className="border-t border-hairline bg-paper px-5 py-2.5 text-sm text-ink/80">
          {status}
        </div>
      )}
    </div>
  );
}
