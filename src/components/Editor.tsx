"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { designFromPdfBytes, loadDesign, renderDesign, renderPdf } from "@/lib/design";
import { DEFAULT_FONT_ID, FONTS, loadFont } from "@/lib/fonts";
import { generatePdf, makeSamplePdf } from "@/lib/generate";
import {
  buildGuests,
  fieldValue,
  guessHasHeader,
  parseFile,
  parseText,
  suggestColumn,
  tooManyRows,
  withIds,
  type GuestList,
  type RawTable,
} from "@/lib/guests";
import { layoutField, type TextLayout } from "@/lib/layout";
import { snapMove, snapResize, type Guides } from "@/lib/snap";
import { LINK_COLUMN, layoutQr, MIN_QR_PT, placeholderLink } from "@/lib/qr";
import { loadEventDetails, openEvent } from "@/lib/sync";
import { clearSaved, loadSaved, saveDesign, saveProject, type GuestImport, type SavedProject } from "@/lib/storage";
import { withFieldDefaults, type Design, type Field, type FontSet } from "@/lib/types";
import AccountMenu from "./AccountMenu";
import AccountPanel from "./AccountPanel";
import { EventDetailsDialog, OpenEventDialog } from "./EventDialogs";
import { useAccountSync } from "./useAccountSync";
import FieldPanel, { MIN_BOX, toMm } from "./FieldPanel";
import GenerateDialog from "./GenerateDialog";
import { GuestTableDialog, PasteDialog } from "./GuestDialogs";

type CompareMode = "off" | "overlay" | "difference";
type Dialog = "paste" | "table" | "generate" | "event" | "open" | null;
type Row = Record<string, string>;
type ProjectData = Omit<SavedProject, "version" | "savedAt">;
type SaveState = { kind: "idle" } | { kind: "saved"; at: number } | { kind: "error" };

interface Drag {
  mode: "move" | "resize";
  id: string;
  startX: number;
  startY: number;
  orig: Pick<Field, "x" | "y" | "w" | "h">;
}


const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const origin = () => (typeof window === "undefined" ? "" : window.location.origin);

function formatSavedAt(at: number) {
  const d = new Date(at);
  const time = d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `às ${time}` : `em ${d.toLocaleDateString("pt-PT")} às ${time}`;
}

export default function Editor() {
  const [fonts, setFonts] = useState<FontSet>({});
  const [design, setDesign] = useState<Design | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<{
    url: string;
    bytes: Uint8Array;
    fields: Field[];
    design: Design;
    row: Row | null;
  } | null>(null);
  const [compare, setCompare] = useState<CompareMode>("off");
  const [k, setK] = useState(1); // CSS pixels per PDF point
  const [dragOver, setDragOver] = useState(false);
  const [guests, setGuests] = useState<GuestList | null>(null);
  const [guestImport, setGuestImport] = useState<GuestImport | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [restored, setRestored] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [guides, setGuides] = useState<Guides | null>(null);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [eventId, setEventId] = useState<string | null>(null);
  const [eventName, setEventName] = useState<string | null>(null);
  /** Personal link token per guest id, once fetched from the server. */
  const [linkTokens, setLinkTokens] = useState<Record<string, string>>({});

  const wrapRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const outRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const guestFileRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const nextId = useRef(1);
  const savedDesignRef = useRef<Design | null>(null);
  const pendingRef = useRef<ProjectData | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Undo/redo of field edits: snapshots of the fields array.
  const historyRef = useRef<{ past: Field[][]; future: Field[][]; stable: Field[] }>({ past: [], future: [], stable: [] });
  const historyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipHistoryRef = useRef(false);
  /** Set before a discrete change (add, delete, duplicate) so it becomes its own undo step. */
  const stepRef = useRef(false);
  const latestFields = useRef(fields);

  const fontsReady = Object.keys(fonts).length === FONTS.length;
  const selected = fields.find((f) => f.id === selectedId) ?? null;
  const guestCount = guests?.rows.length ?? 0;
  const previewAt = Math.min(previewIndex, Math.max(0, guestCount - 1));
  const previewRow: Row | null = guests?.rows[previewAt] ?? null;
  const previewToken = guests ? linkTokens[guests.ids[previewAt]] : undefined;
  // The previewed guest plus their link (real once fetched, otherwise a same-length placeholder).
  const viewRow = useMemo(
    () => (previewRow ? { ...previewRow, [LINK_COLUMN]: previewToken ? `${origin()}/r/${previewToken}` : placeholderLink(origin()) } : null),
    [previewRow, previewToken],
  );
  const needsLinks = fields.some((f) => f.kind === "qr" || f.column === LINK_COLUMN);
  const stale =
    output !== null && (output.fields !== fields || output.design !== design || output.row !== previewRow);
  const mappedColumns = fields.flatMap((f) => (f.column ? [f.column] : []));
  // The field used to name guests in the switcher: the selected one if mapped, else the first mapped.
  const isNameSource = (f: Field | null) => !!f && f.kind === "text" && !!f.column && f.column !== LINK_COLUMN;
  const nameField = (isNameSource(selected) ? selected : null) ?? fields.find(isNameSource) ?? null;
  const guestName = (row: Row, i: number) =>
    (nameField ? fieldValue(nameField, row) : Object.values(row).find(Boolean)) || `Convidado ${i + 1}`;

  // Load all fonts once.
  useEffect(() => {
    Promise.all(FONTS.map((f) => loadFont(f.id)))
      .then((list) => setFonts(Object.fromEntries(list.map((l) => [l.id, l]))))
      .catch((e: Error) => setNotice({ kind: "error", text: e.message }));
  }, []);

  // Bring back the work saved in this browser.
  useEffect(() => {
    loadSaved()
      .then(({ project, design: savedDesign }) => {
        if (savedDesign) {
          savedDesignRef.current = savedDesign;
          setDesign(savedDesign);
        }
        if (project) {
          skipHistoryRef.current = true; // the restored state is the starting point, not an undo step
          setFields(project.fields.map(withFieldDefaults));
          setGuests(project.guests ? withIds(project.guests) : null);
          setEventId(project.eventId ?? null);
          setEventName(project.eventName ?? null);
          setGuestImport(project.guestImport);
          setPreviewIndex(project.previewIndex);
          nextId.current = 1 + Math.max(0, ...project.fields.map((f) => Number(f.id.slice(1)) || 0));
          if (savedDesign || project.fields.length || project.guests) {
            setSaveState({ kind: "saved", at: project.savedAt });
            setNotice({ kind: "info", text: `Recuperámos o seu trabalho (guardado ${formatSavedAt(project.savedAt)}).` });
          }
        }
      })
      .catch(() => setNotice({ kind: "error", text: "Não foi possível ler o trabalho guardado neste navegador." }))
      .finally(() => setRestored(true));
  }, []);

  // Save the design file only when it changes (it can be large).
  useEffect(() => {
    if (!restored || design === savedDesignRef.current) return;
    savedDesignRef.current = design;
    saveDesign(design).catch(() => setSaveState({ kind: "error" }));
  }, [design, restored]);

  const flushSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const data = pendingRef.current;
    if (!data) return;
    pendingRef.current = null;
    saveProject(data)
      .then((at) => setSaveState({ kind: "saved", at }))
      .catch(() => setSaveState({ kind: "error" }));
  }, []);

  // Save fields and guests 1 s after the last change.
  useEffect(() => {
    if (!restored) return;
    pendingRef.current = { fields, guests, guestImport, previewIndex, eventId, eventName };
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flushSave, 1000);
  }, [fields, guests, guestImport, previewIndex, eventId, eventName, restored, flushSave]);

  // Save straight away when the tab is hidden or closed; warn if a save is still pending.
  useEffect(() => {
    const onVisibility = () => document.visibilityState === "hidden" && flushSave();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRef.current) {
        flushSave();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flushSave);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushSave);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flushSave]);

  async function startOver() {
    if (!window.confirm("Apagar o design, os campos e a lista de convidados guardados neste navegador?")) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    pendingRef.current = null;
    try {
      await clearSaved();
    } catch {
      setNotice({ kind: "error", text: "Não foi possível apagar o trabalho guardado." });
      return;
    }
    savedDesignRef.current = null;
    nextId.current = 1;
    historyRef.current = { past: [], future: [], stable: [] };
    skipHistoryRef.current = true;
    setHistoryCounts({ undo: 0, redo: 0 });
    setDesign(null);
    setFields([]);
    setGuests(null);
    setGuestImport(null);
    setPreviewIndex(0);
    setSelectedId(null);
    setOutput(null);
    setCompare("off");
    setNotice(null);
    setSaveState({ kind: "idle" });
    setEventId(null);
    setEventName(null);
    setLinkTokens({});
  }

  // Fit the page to the available space.
  useEffect(() => {
    const el = wrapRef.current;
    if (!design || !el) return;
    const update = () => {
      const kw = (el.clientWidth - 48) / design.widthPt;
      const kh = (window.innerHeight - 160) / design.heightPt;
      setK(Math.max(0.3, Math.min(kw, kh, 3)));
    };
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [design]);

  // Draw the design background.
  useEffect(() => {
    if (design && bgRef.current) {
      renderDesign(design, bgRef.current, k).catch((e: Error) => setNotice({ kind: "error", text: e.message }));
    }
  }, [design, k]);

  // Draw the generated PDF for comparison.
  useEffect(() => {
    if (output && compare !== "off" && outRef.current) {
      renderPdf(output.bytes, 0, outRef.current, k).catch((e: Error) => setNotice({ kind: "error", text: e.message }));
    }
  }, [output, compare, k]);

  // Free the download URL when it is replaced.
  useEffect(() => () => void (output && URL.revokeObjectURL(output.url)), [output]);

  const layouts = useMemo(() => {
    const map: Record<string, TextLayout> = {};
    for (const f of fields) {
      const lf = fonts[f.fontId];
      if (lf && f.kind === "text") map[f.id] = layoutField(lf.font, f, fieldValue(f, viewRow));
    }
    return map;
  }, [fields, fonts, viewRow]);

  /** What each field shows for the previewed guest (QR fields: their link, or a placeholder). */
  const previewValues = (): Record<string, string> =>
    Object.fromEntries(
      fields.map((f) => [f.id, f.kind === "qr" ? fieldValue(f, viewRow) || placeholderLink(origin()) : fieldValue(f, viewRow)]),
    );

  const account = useAccountSync({ restored, eventId, setEventId, design, fields, guests, nameOf: guestName });

  async function saveToAccount() {
    if (!design) return;
    const name = eventName || design.name.replace(/\.[^.]+$/, "") || "O meu evento";
    setEventName(name);
    await account.saveToAccount(name);
  }

  async function openFromAccount(id: string) {
    if (!eventId && (design || guests) && !window.confirm("Substituir o trabalho aberto neste navegador pelo evento da conta?")) return;
    setDialog(null);
    setNotice({ kind: "info", text: "A abrir o evento…" });
    try {
      const [r, details] = await Promise.all([openEvent(id), loadEventDetails(id)]);
      skipHistoryRef.current = true;
      historyRef.current = { past: [], future: [], stable: r.fields };
      setHistoryCounts({ undo: 0, redo: 0 });
      nextId.current = 1 + Math.max(0, ...r.fields.map((f) => Number(f.id.slice(1)) || 0));
      setDesign(r.design);
      setFields(r.fields);
      setGuests(r.guests);
      setGuestImport(null);
      setPreviewIndex(0);
      setSelectedId(null);
      setOutput(null);
      setCompare("off");
      setLinkTokens({});
      setEventId(id);
      setEventName(details.name);
      account.markSynced(id, r.design, r.fields, r.guests);
      setNotice({ kind: "info", text: `Evento “${details.name}” aberto.` });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  }

  function unlinkFromAccount() {
    if (!window.confirm("Desligar este trabalho da conta? O evento continua guardado na conta; as próximas alterações ficam só neste navegador.")) return;
    setEventId(null);
    setEventName(null);
    setLinkTokens({});
  }

  /** Rows for batch generation: adds each guest's personal link when the design uses it. */
  async function prepareRows(): Promise<Row[]> {
    if (!guests) return [];
    if (!needsLinks) return guests.rows;
    if (!account.userId || !eventId) {
      throw new Error("Este design tem um QR code ou link: guarde primeiro o evento na conta (secção “Conta”, à esquerda).");
    }
    const tokens = await account.getLinkTokens();
    setLinkTokens(tokens);
    return guests.rows.map((r, i) => {
      const t = tokens[guests.ids[i]];
      return { ...r, [LINK_COLUMN]: t ? `${origin()}/r/${t}` : "" };
    });
  }

  const addQrField = () => {
    if (!design) return;
    const size = 72; // about 2.5 cm
    const n = nextId.current++;
    const field = withFieldDefaults({
      id: `f${n}`,
      kind: "qr",
      label: "QR code",
      text: "",
      x: (design.widthPt - size) / 2,
      y: Math.max(0, design.heightPt - size - 48),
      w: size,
      h: size,
      fontId: DEFAULT_FONT_ID,
      maxSize: 12,
      minSize: 6,
      color: "#1c1917",
      align: "center",
    });
    markStep();
    setFields((fs) => [...fs, field]);
    setSelectedId(field.id);
    setCompare("off");
  };

  const updateField = (id: string, patch: Partial<Field>) =>
    setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const removeField = (id: string) => {
    markStep();
    setFields((fs) => fs.filter((f) => f.id !== id));
    setSelectedId(null);
  };

  /** Records the current fields as one undo step (if they changed). */
  const commitHistory = useCallback(() => {
    if (historyTimer.current) clearTimeout(historyTimer.current);
    historyTimer.current = null;
    const h = historyRef.current;
    const current = latestFields.current;
    if (current === h.stable) return;
    h.past.push(h.stable);
    if (h.past.length > 100) h.past.shift();
    h.future = [];
    h.stable = current;
    setHistoryCounts({ undo: h.past.length, redo: 0 });
  }, []);

  // Group quick successive edits (typing, nudging) into one step; drags commit when they end.
  useEffect(() => {
    latestFields.current = fields;
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      historyRef.current.stable = fields;
      return;
    }
    if (stepRef.current) {
      stepRef.current = false;
      commitHistory();
      return;
    }
    if (historyTimer.current) clearTimeout(historyTimer.current);
    if (!dragRef.current) historyTimer.current = setTimeout(commitHistory, 400);
  }, [fields, commitHistory]);

  /** Closes any pending edit group and makes the next change a separate undo step. */
  const markStep = () => {
    commitHistory();
    stepRef.current = true;
  };

  const undo = useCallback(() => {
    commitHistory();
    const h = historyRef.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(h.stable);
    h.stable = prev;
    skipHistoryRef.current = true;
    setFields(prev);
    setHistoryCounts({ undo: h.past.length, redo: h.future.length });
  }, [commitHistory]);

  const redo = useCallback(() => {
    commitHistory();
    const h = historyRef.current;
    const next = h.future.pop();
    if (!next) return;
    h.past.push(h.stable);
    h.stable = next;
    skipHistoryRef.current = true;
    setFields(next);
    setHistoryCounts({ undo: h.past.length, redo: h.future.length });
  }, [commitHistory]);

  const duplicateField = useCallback(
    (id: string) => {
      if (!design) return;
      const newId = `f${nextId.current++}`;
      commitHistory();
      stepRef.current = true;
      setFields((fs) => {
        const f = fs.find((x) => x.id === id);
        if (!f) return fs;
        const copy = {
          ...f,
          id: newId,
          label: `${f.label} (cópia)`,
          x: clamp(f.x + 10, 0, design.widthPt - f.w),
          y: clamp(f.y + 10, 0, design.heightPt - f.h),
        };
        return [...fs, copy];
      });
      setSelectedId(newId);
    },
    [design, commitHistory],
  );

  const addField = (cx: number, cy: number) => {
    if (!design) return;
    const w = Math.min(240, design.widthPt * 0.7);
    const h = 44;
    const n = nextId.current++;
    const label = n === 1 ? "Nome" : `Campo ${n}`;
    const field = withFieldDefaults({
      id: `f${n}`,
      label,
      text: n === 1 ? "Maria da Conceição Machava" : "Texto",
      column: guests ? suggestColumn(label, guests.columns) : null,
      x: clamp(cx - w / 2, 0, design.widthPt - w),
      y: clamp(cy - h / 2, 0, design.heightPt - h),
      w,
      h,
      fontId: DEFAULT_FONT_ID,
      maxSize: 30,
      minSize: 10,
      color: "#3b2f2f",
      align: "center",
    });
    markStep();
    setFields((fs) => [...fs, field]);
    setSelectedId(field.id);
  };

  // Keyboard: Ctrl+Z / Ctrl+Shift+Z undo/redo, Ctrl+D duplicates, arrows nudge (Shift = 10 pt), Delete removes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!design || dialog) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return; // inputs undo their own text
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "z" || key === "y")) {
        e.preventDefault();
        if (key === "y" || e.shiftKey) redo();
        else undo();
        return;
      }
      if (e.key === "Escape" && compare !== "off") {
        setCompare("off");
        return;
      }
      if (!selectedId) return;
      if (mod && key === "d") {
        e.preventDefault();
        duplicateField(selectedId);
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      const d: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (d[e.key]) {
        e.preventDefault();
        const [dx, dy] = d[e.key];
        setFields((fs) =>
          fs.map((f) =>
            f.id === selectedId
              ? { ...f, x: clamp(f.x + dx, 0, design.widthPt - f.w), y: clamp(f.y + dy, 0, design.heightPt - f.h) }
              : f,
          ),
        );
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        commitHistory();
        stepRef.current = true;
        setFields((fs) => fs.filter((f) => f.id !== selectedId));
        setSelectedId(null);
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, design, dialog, undo, redo, duplicateField, commitHistory, compare]);

  /** Builds the guest list from imported cells and points fields at matching columns. */
  function applyGuests(raw: RawTable, hasHeader: boolean, source: string) {
    const list = buildGuests(raw, hasHeader);
    if (list.rows.length === 0) {
      setNotice({ kind: "error", text: "Não encontrei convidados nessa lista." });
      return;
    }
    setGuestImport({ raw, hasHeader, source });
    setGuests(list);
    setPreviewIndex(0);
    markStep();
    setFields((fs) =>
      fs.map((f) => ({
        ...f,
        column: f.column && list.columns.includes(f.column) ? f.column : suggestColumn(f.label, list.columns),
      })),
    );
    setNotice(
      tooManyRows(raw, hasHeader)
        ? { kind: "info", text: `A lista tem mais de ${list.rows.length} linhas; foram importadas as primeiras ${list.rows.length}.` }
        : null,
    );
  }

  function importRaw(raw: RawTable, source: string) {
    applyGuests(raw, guessHasHeader(raw), source);
  }

  async function openGuestFile(file: File) {
    try {
      importRaw(parseFile(new Uint8Array(await file.arrayBuffer())), file.name);
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message || "Não foi possível ler a lista." });
    }
  }

  const isGuestFile = (f: File) => /\.(csv|txt|tsv|xlsx|xls|ods)$/i.test(f.name);

  async function openFile(file: File) {
    setNotice(null);
    try {
      const d = await loadDesign(file);
      setDesign(d);
      setOutput(null);
      setCompare("off");
      if (d.pageCount > 1) setNotice({ kind: "info", text: `O PDF tem ${d.pageCount} páginas; está a usar a primeira.` });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message || "Não foi possível abrir o ficheiro." });
    }
  }

  async function loadSample() {
    setNotice(null);
    try {
      const bytes = await makeSamplePdf(fonts);
      setDesign(await designFromPdfBytes(bytes, "exemplo.pdf"));
      setOutput(null);
      setCompare("off");
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  }

  async function generate() {
    if (!design) return;
    setBusy(true);
    setNotice(null);
    try {
      const bytes = await generatePdf(design, fields, fonts, previewValues());
      const url = URL.createObjectURL(new Blob([bytes.slice()], { type: "application/pdf" }));
      setOutput({ url, bytes, fields, design, row: previewRow });
      setCompare("difference");
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  // ---- pointer handling on the page ----
  const pagePoint = (e: { clientX: number; clientY: number }) => {
    const r = wrapRef.current!.querySelector("[data-page]")!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };

  const onPageDown = (e: ReactPointerEvent) => {
    if (e.target !== e.currentTarget) return;
    if (compare !== "off") return setCompare("off"); // a click on the page returns to editing
    if (selectedId) return setSelectedId(null);
    const p = pagePoint(e);
    addField(p.x, p.y);
  };

  const startDrag = (e: ReactPointerEvent, f: Field, mode: Drag["mode"]) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(f.id);
    dragRef.current = { mode, id: f.id, startX: e.clientX, startY: e.clientY, orig: { x: f.x, y: f.y, w: f.w, h: f.h } };
  };

  const onDragMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d || !design) return;
    const dx = (e.clientX - d.startX) / k;
    const dy = (e.clientY - d.startY) / k;
    const page = { w: design.widthPt, h: design.heightPt };
    const others = fields.filter((f) => f.id !== d.id);
    const threshold = 6 / k; // 6 screen pixels
    if (d.mode === "move") {
      let x = clamp(d.orig.x + dx, 0, page.w - d.orig.w);
      let y = clamp(d.orig.y + dy, 0, page.h - d.orig.h);
      if (!e.altKey) {
        const s = snapMove({ x, y, w: d.orig.w, h: d.orig.h }, others, page, threshold);
        x = clamp(s.x, 0, page.w - d.orig.w);
        y = clamp(s.y, 0, page.h - d.orig.h);
        setGuides(s.guides);
      } else setGuides(null);
      updateField(d.id, { x, y });
    } else {
      let w = clamp(d.orig.w + dx, MIN_BOX, page.w - d.orig.x);
      let h = clamp(d.orig.h + dy, MIN_BOX, page.h - d.orig.y);
      if (!e.altKey) {
        const s = snapResize({ x: d.orig.x, y: d.orig.y, w, h }, others, page, threshold);
        w = clamp(s.w, MIN_BOX, page.w - d.orig.x);
        h = clamp(s.h, MIN_BOX, page.h - d.orig.y);
        setGuides(s.guides);
      } else setGuides(null);
      updateField(d.id, { w, h });
    }
  };

  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setGuides(null);
    commitHistory(); // the whole drag is one undo step
  };

  const showBoxes = compare === "off";

  return (
    <div className="flex h-screen flex-col bg-stone-100 text-stone-900">
      <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-5 py-3">
        <h1 className="text-base font-semibold">Pure Invite</h1>
        <span className="text-sm text-stone-500">Design · Campos · Convidados · Gerar</span>
        {design && (
          <div className="ml-4 flex gap-1">
            <button
              onClick={undo}
              disabled={historyCounts.undo === 0}
              title="Desfazer (Ctrl+Z)"
              aria-label="Desfazer"
              className="rounded-lg px-2 py-1 text-lg leading-none text-stone-600 hover:bg-stone-100 disabled:opacity-30"
            >
              ↶
            </button>
            <button
              onClick={redo}
              disabled={historyCounts.redo === 0}
              title="Refazer (Ctrl+Shift+Z)"
              aria-label="Refazer"
              className="rounded-lg px-2 py-1 text-lg leading-none text-stone-600 hover:bg-stone-100 disabled:opacity-30"
            >
              ↷
            </button>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {saveState.kind === "saved" && (
            <span className="mr-2 text-xs text-stone-500" title="Guardado automaticamente neste navegador">
              Guardado {formatSavedAt(saveState.at)}
            </span>
          )}
          {saveState.kind === "error" && (
            <span className="mr-2 text-xs font-medium text-red-700" title="O navegador recusou guardar (espaço cheio ou janela privada?)">
              Não foi possível guardar
            </span>
          )}
          {output && (
            <>
              <label className="text-sm text-stone-600" htmlFor="compare">
                Comparar com o PDF
              </label>
              <select
                id="compare"
                value={compare}
                onChange={(e) => setCompare(e.target.value as CompareMode)}
                className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm"
              >
                <option value="off">Desligado</option>
                <option value="overlay">Sobrepor 50%</option>
                <option value="difference">Diferença</option>
              </select>
              <a
                href={output.url}
                download={`convite-${design?.name.replace(/\.[^.]+$/, "") ?? "teste"}.pdf`}
                className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-50"
              >
                Descarregar PDF
              </a>
            </>
          )}
          <button
            onClick={generate}
            disabled={!design || !fontsReady || busy}
            title="Gera só o convite que está a ver, para comparar com o ecrã"
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-40"
          >
            {busy ? "A gerar…" : "PDF de teste"}
          </button>
          <button
            onClick={() => setDialog("generate")}
            disabled={!design || !fontsReady || guestCount === 0 || fields.length === 0}
            title={guestCount === 0 ? "Importe primeiro a lista de convidados" : undefined}
            className="rounded-lg bg-rose-700 px-4 py-1.5 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-40"
          >
            Gerar convites{guestCount ? ` (${guestCount})` : ""}
          </button>
          <span className="mx-1 h-6 w-px bg-stone-200" />
          <AccountMenu />
        </div>
      </header>

      {notice && (
        <div
          className={`px-5 py-2 text-sm ${notice.kind === "error" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}
        >
          {notice.text}
          <button className="ml-3 underline" onClick={() => setNotice(null)}>
            fechar
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Left: design and field list */}
        <aside className="w-60 shrink-0 space-y-5 overflow-y-auto border-r border-stone-200 bg-white p-4">
          <AccountPanel
            userId={account.userId}
            eventId={eventId}
            eventName={eventName}
            status={account.status}
            hasDesign={!!design}
            onSave={saveToAccount}
            onOpen={() => setDialog("open")}
            onDetails={() => setDialog("event")}
            onRetry={() => void account.syncNow()}
            onUnlink={unlinkFromAccount}
          />
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Design</h2>
            <button
              onClick={() => fileRef.current?.click()}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-50"
            >
              Carregar PDF / PNG / JPG
            </button>
            <button
              onClick={loadSample}
              disabled={!fontsReady}
              className="w-full rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100 disabled:opacity-40"
            >
              Usar convite de exemplo
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) openFile(f);
                e.target.value = "";
              }}
            />
            {design && (
              <p className="text-xs text-stone-500">
                {design.name} · {toMm(design.widthPt)} × {toMm(design.heightPt)} mm
              </p>
            )}
            {(design || guests) && (
              <button onClick={startOver} className="text-xs text-stone-500 underline hover:text-red-700">
                Começar de novo
              </button>
            )}
          </section>

          {design && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Campos</h2>
                <button
                  onClick={addQrField}
                  className="rounded-md px-2 py-0.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  title="Um QR code que abre a página pessoal de cada convidado"
                >
                  + QR code
                </button>
              </div>
              {fields.length === 0 && (
                <p className="text-sm text-stone-500">Clique em qualquer sítio do design para adicionar um campo.</p>
              )}
              <ul className="space-y-1">
                {fields.map((f) => (
                  <li key={f.id}>
                    <button
                      onClick={() => {
                        setSelectedId(f.id);
                        setCompare("off");
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                        f.id === selectedId ? "bg-rose-50 text-rose-900" : "hover:bg-stone-100"
                      }`}
                    >
                      <span className="truncate">{f.label}</span>
                      {layouts[f.id]?.overflow ? (
                        <span className="text-xs text-red-600">não cabe</span>
                      ) : (
                        (f.kind === "qr" || f.column) && (
                          <span className="truncate pl-2 text-xs text-stone-400">
                            {f.kind === "qr" || f.column === LINK_COLUMN ? "link" : f.column}
                          </span>
                        )
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {design && (
            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Convidados</h2>
              <button
                onClick={() => guestFileRef.current?.click()}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium hover:bg-stone-50"
              >
                Importar Excel / CSV
              </button>
              <button
                onClick={() => setDialog("paste")}
                className="w-full rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100"
              >
                Colar lista
              </button>
              <input
                ref={guestFileRef}
                type="file"
                accept=".csv,.txt,.tsv,.xlsx,.xls,.ods"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) openGuestFile(f);
                  e.target.value = "";
                }}
              />
              {guests && (
                <div className="space-y-2 rounded-lg bg-stone-50 p-3 text-sm">
                  <p>
                    <span className="font-medium">{guestCount} convidados</span>
                    <span className="block truncate text-xs text-stone-500">{guestImport?.source ?? "Da conta"}</span>
                  </p>
                  {guestImport && (
                    <label className="flex items-center gap-2 text-xs text-stone-600">
                      <input
                        type="checkbox"
                        checked={guestImport.hasHeader}
                        onChange={(e) => applyGuests(guestImport.raw, e.target.checked, guestImport.source)}
                      />
                      A primeira linha tem os títulos
                    </label>
                  )}
                  <p className="text-xs text-stone-500">Colunas: {guests.columns.join(", ")}</p>
                  <button onClick={() => setDialog("table")} className="text-xs font-medium text-rose-700 underline">
                    Ver / editar lista
                  </button>
                </div>
              )}
            </section>
          )}
        </aside>

        {/* Centre: the page */}
        <main
          ref={wrapRef}
          className={`relative flex min-w-0 flex-1 items-center justify-center overflow-auto p-6 pt-16 ${dragOver ? "bg-rose-50" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f && design && isGuestFile(f)) openGuestFile(f);
            else if (f) openFile(f);
          }}
        >
          {design && guests && (
            <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-stone-200 bg-white/90 px-2 py-1 text-sm shadow-sm backdrop-blur">
              <button
                className="rounded px-2 py-1 hover:bg-stone-100 disabled:opacity-30"
                disabled={previewAt === 0}
                onClick={() => setPreviewIndex(previewAt - 1)}
                aria-label="Convidado anterior"
              >
                ‹
              </button>
              <select
                value={previewAt}
                onChange={(e) => setPreviewIndex(Number(e.target.value))}
                className="max-w-56 rounded bg-transparent px-1 py-1"
                aria-label="Convidado em pré-visualização"
              >
                {guests.rows.map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {guestName(r, i)}
                  </option>
                ))}
              </select>
              <button
                className="rounded px-2 py-1 hover:bg-stone-100 disabled:opacity-30"
                disabled={previewAt >= guestCount - 1}
                onClick={() => setPreviewIndex(previewAt + 1)}
                aria-label="Convidado seguinte"
              >
                ›
              </button>
              {nameField && (
                <>
                  <span className="mx-1 h-4 w-px bg-stone-200" />
                  {(["shortest", "longest"] as const).map((which) => (
                    <button
                      key={which}
                      className="whitespace-nowrap rounded px-2 py-1 text-xs text-stone-600 hover:bg-stone-100"
                      onClick={() => {
                        const lens = guests.rows.map((r) => fieldValue(nameField, r).length);
                        const target = which === "shortest" ? Math.min(...lens) : Math.max(...lens);
                        setPreviewIndex(lens.indexOf(target));
                      }}
                    >
                      {which === "shortest" ? "mais curto" : "mais longo"}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
          {!design ? (
            <div className="max-w-sm rounded-xl border-2 border-dashed border-stone-300 p-10 text-center text-stone-500">
              <p className="font-medium text-stone-700">Arraste para aqui o seu convite</p>
              <p className="mt-1 text-sm">PDF exportado do Canva (recomendado: “PDF para impressão”), PNG ou JPG.</p>
              {(!fontsReady || !restored) && <p className="mt-3 text-xs">A carregar…</p>}
            </div>
          ) : (
            <div
              data-page
              className="relative shrink-0 bg-white shadow-lg"
              style={{ width: design.widthPt * k, height: design.heightPt * k }}
            >
              <canvas
                ref={bgRef}
                className="pointer-events-none absolute inset-0"
                style={{ width: design.widthPt * k, height: design.heightPt * k }}
              />

              {/* Text drawn from the same glyph outlines the PDF uses. */}
              <svg
                className="pointer-events-none absolute inset-0"
                width={design.widthPt * k}
                height={design.heightPt * k}
                viewBox={`0 0 ${design.widthPt} ${design.heightPt}`}
              >
                {fields.map((f) => {
                  if (f.kind === "qr") {
                    const q = layoutQr(fieldValue(f, viewRow) || placeholderLink(origin()), f);
                    return (
                      <g key={f.id} data-qr={f.id}>
                        {f.qrBackground && <rect x={q.x} y={q.y} width={q.size} height={q.size} fill="#ffffff" />}
                        <path d={q.path} transform={`translate(${q.x} ${q.y}) scale(${q.module})`} fill={f.color} />
                      </g>
                    );
                  }
                  const L = layouts[f.id];
                  if (!L) return null;
                  return (
                    <g key={f.id} fill={f.color}>
                      {L.lines.flatMap((line, li) =>
                        line.glyphs.map((g, i) => (
                          <path
                            key={`${li}-${i}`}
                            d={g.path.toSVG()}
                            transform={`translate(${line.positions[i]} ${line.baseline}) scale(${L.scale} ${-L.scale})`}
                          />
                        )),
                      )}
                    </g>
                  );
                })}
              </svg>

              {output && compare !== "off" && (
                <canvas
                  ref={outRef}
                  data-output
                  className="pointer-events-none absolute inset-0"
                  style={{
                    width: design.widthPt * k,
                    height: design.heightPt * k,
                    opacity: compare === "overlay" ? 0.5 : 1,
                    mixBlendMode: compare === "difference" ? "difference" : "normal",
                  }}
                />
              )}

              {/* Interaction layer */}
              <div className="absolute inset-0 cursor-crosshair" onPointerDown={onPageDown}>
                {showBoxes &&
                  guides?.v.map((x) => (
                    <div key={`v${x}`} data-guide className="pointer-events-none absolute inset-y-0 w-px bg-rose-500" style={{ left: x * k }} />
                  ))}
                {showBoxes &&
                  guides?.h.map((y) => (
                    <div key={`h${y}`} data-guide className="pointer-events-none absolute inset-x-0 h-px bg-rose-500" style={{ top: y * k }} />
                  ))}
                {showBoxes &&
                  fields.map((f) => {
                    const isSel = f.id === selectedId;
                    const over = f.kind === "qr" ? Math.min(f.w, f.h) < MIN_QR_PT : layouts[f.id]?.overflow;
                    return (
                      <div
                        key={f.id}
                        data-field={f.id}
                        onPointerDown={(e) => startDrag(e, f, "move")}
                        onPointerMove={onDragMove}
                        onPointerUp={endDrag}
                        className={`absolute cursor-move touch-none border ${
                          over
                            ? "border-red-500"
                            : isSel
                              ? "border-rose-600"
                              : "border-dashed border-stone-400/70 hover:border-rose-400"
                        }`}
                        style={{ left: f.x * k, top: f.y * k, width: f.w * k, height: f.h * k }}
                      >
                        {isSel && (
                          <div
                            onPointerDown={(e) => startDrag(e, f, "resize")}
                            onPointerMove={onDragMove}
                            onPointerUp={endDrag}
                            className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border border-rose-600 bg-white"
                          />
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {output && compare !== "off" && (
            <div className="absolute bottom-4 left-1/2 flex w-max max-w-[90%] -translate-x-1/2 items-center gap-3 rounded-lg bg-stone-900/85 px-3 py-2 text-xs text-white">
              <span>
                {stale
                  ? "O PDF está desatualizado — gere de novo para comparar."
                  : compare === "difference"
                    ? "Modo diferença: o que coincide fica preto. Um contorno fino é normal (suavização); um texto duplicado ou desviado indica erro."
                    : "PDF gerado sobreposto a 50%."}
              </span>
              <button
                onClick={() => setCompare("off")}
                className="shrink-0 rounded-md bg-white px-2.5 py-1 font-medium text-stone-900 hover:bg-stone-200"
              >
                Voltar a editar
              </button>
            </div>
          )}
        </main>

        {/* Right: properties of the selected field */}
        <aside className="w-72 shrink-0 overflow-y-auto border-l border-stone-200 bg-white p-4">
          {!selected ? (
            <p className="text-sm text-stone-500">
              {design ? "Selecione um campo para editar." : "Carregue um design para começar."}
            </p>
          ) : (
            <FieldPanel
              field={selected}
              layout={layouts[selected.id]}
              columns={guests?.columns ?? null}
              onChange={(patch) => updateField(selected.id, patch)}
              onDelete={() => removeField(selected.id)}
            />
          )}
        </aside>
      </div>

      {dialog === "paste" && (
        <PasteDialog
          onClose={() => setDialog(null)}
          onImport={(text) => {
            setDialog(null);
            importRaw(parseText(text), "Lista colada");
          }}
        />
      )}
      {dialog === "table" && guests && (
        <GuestTableDialog
          guests={guests}
          mappedColumns={mappedColumns}
          onChange={setGuests}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "event" && eventId && (
        <EventDetailsDialog eventId={eventId} onClose={() => setDialog(null)} onSaved={(d) => setEventName(d.name)} />
      )}
      {dialog === "open" && (
        <OpenEventDialog currentEventId={eventId} onClose={() => setDialog(null)} onOpen={openFromAccount} />
      )}
      {dialog === "generate" && design && guests && (
        <GenerateDialog
          design={design}
          fields={fields}
          fonts={fonts}
          guests={guests}
          prepareRows={prepareRows}
          onClose={() => setDialog(null)}
          onShowGuest={(i) => {
            setPreviewIndex(i);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
