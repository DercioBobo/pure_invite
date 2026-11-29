"use client";

// A text box for a table ("4", "Noivos") with the existing tables underneath. Opening it shows
// every table; typing narrows the list, and a name that is not there makes a new table.
// A table without room for the people being seated is shown but can't be picked.
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { normalize } from "@/lib/guests";

export interface TableOption {
  key: string;
  /** What goes in the cell ("4"). */
  value: string;
  /** How it is shown ("Mesa 4"). */
  label: string;
  /** People already there. */
  people: number;
  /** Places at the table, when it is on the room plan; null = no limit known. */
  seats: number | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why a table can't take `need` more people, or null when it can. */
export function noRoom(o: TableOption, need: number): string | null {
  if (o.seats === null || o.people + need <= o.seats) return null;
  // need 0: the whole table moves to one with `seats` places.
  if (need === 0) return `${plural(o.people, "pessoa", "pessoas")}, só ${o.seats} lugares`;
  const free = Math.max(0, o.seats - o.people);
  return free === 0 ? "Cheia" : `Só ${plural(free, "lugar", "lugares")}`;
}

export function TablePicker({
  value,
  onChange,
  onPick,
  options,
  need,
  current,
  openOnFocus = false,
  inputProps,
}: {
  value: string;
  onChange: (value: string) => void;
  /** A table chosen from the list. */
  onPick: (value: string) => void;
  options: TableOption[];
  /** People who would sit there. */
  need: number;
  /** The table they are at now (left out of the list). */
  current?: string;
  openOnFocus?: boolean;
  inputProps?: InputHTMLAttributes<HTMLInputElement> & Record<`data-${string}`, string | number | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [hover, setHi] = useState(-1);
  const [box, setBox] = useState<DOMRect | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const q = normalize(value.trim());
  const all = options.filter((o) => o.key && o.key !== current);
  const shown = typed && q ? all.filter((o) => normalize(o.label).includes(q) || normalize(o.value).includes(q)) : all;
  const exact = all.find((o) => normalize(o.value) === q || normalize(o.label) === q);
  const exactFull = exact ? noRoom(exact, need) : null;
  const isNew = typed && q && !exact;
  const visible = open && (shown.length > 0 || isNew || exactFull);
  const hi = hover < shown.length ? hover : -1;
  const listId = useId();

  const place = () => input.current && setBox(input.current.getBoundingClientRect());
  const show = () => {
    setTyped(false);
    setHi(-1);
    setOpen(true);
    place();
  };

  // Follow the box while the page or the list scrolls.
  useEffect(() => {
    if (!open) return;
    const onMove = () => input.current && setBox(input.current.getBoundingClientRect());
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  function pick(o: TableOption) {
    if (noRoom(o, need)) return;
    setOpen(false);
    onPick(o.value);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (visible && shown.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      let i = hi;
      for (let n = 0; n < shown.length; n++) {
        i = (i + step + shown.length) % shown.length;
        if (!noRoom(shown[i], need)) break;
      }
      setHi(i);
      return;
    }
    if (visible && e.key === "Enter" && hi >= 0 && shown[hi]) {
      e.preventDefault();
      pick(shown[hi]);
      return;
    }
    if (visible && e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "Enter" || e.key === "Escape") setOpen(false);
    inputProps?.onKeyDown?.(e);
  }

  return (
    <>
      <input
        autoComplete="off"
        {...inputProps}
        ref={input}
        role="combobox"
        aria-expanded={!!visible}
        aria-controls={listId}
        aria-autocomplete="list"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setHi(-1);
          setOpen(true);
          place();
        }}
        onPointerDown={(e) => {
          if (!open) show();
          inputProps?.onPointerDown?.(e);
        }}
        onFocus={(e) => {
          if (openOnFocus) show();
          inputProps?.onFocus?.(e);
        }}
        onBlur={(e) => {
          setOpen(false);
          inputProps?.onBlur?.(e);
        }}
        onKeyDown={onKeyDown}
      />
      {visible &&
        box &&
        createPortal(
          <div
            role="listbox"
            id={listId}
            data-table-picker
            onMouseDown={(e) => e.preventDefault()}
            style={{ position: "fixed", left: box.left, top: box.bottom + 6, minWidth: Math.max(box.width, 240) }}
            className="z-50 max-h-72 overflow-y-auto rounded-2xl border border-hairline bg-paper p-1.5 text-sm shadow-float"
          >
            {shown.map((o, i) => {
              const full = noRoom(o, need);
              return (
                <button
                  key={o.key}
                  type="button"
                  role="option"
                  aria-selected={i === hi}
                  aria-disabled={!!full}
                  data-option={o.label}
                  onClick={() => pick(o)}
                  onMouseEnter={() => !full && setHi(i)}
                  className={`flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2 text-left ${
                    full ? "cursor-not-allowed text-muted/70" : i === hi ? "bg-linen" : "hover:bg-linen/70"
                  }`}
                >
                  <span className={`truncate ${full ? "" : "font-medium text-ink"}`}>{o.label}</span>
                  <span className={`shrink-0 text-[12.5px] tabular-nums ${full ? "text-danger/80" : "text-muted"}`}>
                    {full ?? (o.seats !== null ? `${o.people}/${o.seats} lugares` : plural(o.people, "pessoa", "pessoas"))}
                  </span>
                </button>
              );
            })}
            {exactFull && exact && (
              <p className="px-3 py-2 text-[12.5px] text-danger">
                {need === 0
                  ? `A ${exact.label} tem ${plural(exact.people, "pessoa", "pessoas")}; esta mesa só tem ${exact.seats} lugares.`
                  : `A ${exact.label} não tem lugar para ${plural(need, "pessoa", "pessoas")}.`}
              </p>
            )}
            {isNew && <p className="px-3 py-2 text-[12.5px] text-muted">Enter: nova mesa «{value.trim()}»</p>}
          </div>,
          document.body,
        )}
    </>
  );
}
