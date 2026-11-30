"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, ReactNode, PointerEvent as ReactPointerEvent } from "react";
import { designFromPdfBytes, loadDesign, renderDesign, renderPdf } from "@/lib/design";
import { DEFAULT_FONT_ID, FONTS, loadFont } from "@/lib/fonts";
import { generatePdf, makeSamplePdf } from "@/lib/generate";
import { cleanPlan, type FloorPlan } from "@/lib/floorplan";
import { readPlacedImage } from "@/lib/image";
import { cleanSeats, SEATS_COLUMN, seatsFor } from "@/lib/people";
import { TABLE_COLUMN, tableColumn } from "@/lib/seating";
import {
  fieldShows,
  fieldsFor,
  fieldValue,
  parseFile,
  seatsColumn,
  customUrl,
  giftsUrl,
  linkKey,
  ownText,
  suggestColumn,
  withIds,
  type GuestList,
  type RawTable,
} from "@/lib/guests";
import { layoutField, type TextLayout } from "@/lib/layout";
import { snapMove, snapResize, type Guides } from "@/lib/snap";
import { fieldIcon, ICON_FILLED, ICON_GRID, ICON_PATHS, ICON_STROKE, type IconName } from "@/lib/icons";
import { IconGlyph, WhatsAppLogo } from "./IconGlyph";
import { eventMapOf, mapUrl } from "@/lib/maps";
import { eventType } from "@/lib/eventTypes";
import type { TemplateEvent } from "@/lib/standardTemplates";

import { countGifts } from "@/lib/giftsDb";
import { DEFAULT_MESSAGE, waNumber, waUrl } from "@/lib/whatsapp";
import { LINK_COLUMN, layoutQr, MIN_QR_PT, placeholderLink } from "@/lib/qr";
import { deleteEvent, loadEventDetails, openEvent, renameEvent, type EventDetails } from "@/lib/sync";
import {
  MAX_PROJECTS,
  ProjectLimitError,
  clearProject,
  createProject,
  deleteProject,
  loadProjectData,
  loadWorkspace,
  renameProject,
  saveDesign,
  saveProject,
  setActiveProject,
  type ProjectMeta,
  type SavedProject,
} from "@/lib/storage";
import { withFieldDefaults, type Design, type Field, type FontSet } from "@/lib/types";
import {
  CalendarHeart,
  Download,
  Eye,
  List,
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  UserCheck,
  Gift,
  Link as LinkIcon,
  MapPin,
  Plus,
  Armchair,
  FileDown,
  FileText,
  LayoutTemplate,
  LoaderCircle,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ScanEye,
  Send,
  Image as ImageIcon,
  UsersRound,
  Type,
  Upload,
  UploadCloud,
  X,
} from "lucide-react";
import TopBar, { STEPS, Wordmark, type Step } from "./TopBar";
import { GroupTitle, Segmented, ui } from "./ui";
import Welcome from "./Welcome";
import TemplateGallery from "./TemplateGallery";
import { downloadBytes, guestTemplateWorkbook, XLSX_MIME } from "@/lib/template";
import { EventDetailsDialog, OpenEventDialog } from "./EventDialogs";
import { useAccountSync } from "./useAccountSync";
import FieldPanel, { MIN_BOX, toMm } from "./FieldPanel";
import GenerateDialog from "./GenerateDialog";
import GuestsTable from "./GuestsTable";
import ImportDialog from "./ImportDialog";
import Modal from "./Modal";
import ProjectSwitcher from "./ProjectSwitcher";

type CompareMode = "off" | "overlay" | "difference";
type Dialog = "import" | "generate" | "event" | "open" | "rename" | "delete-project" | "templates" | null;
type Row = Record<string, string>;
/** What templates need from the event's details. */
const templateEventOf = (d: Partial<EventDetails>): TemplateEvent => ({
  startsAt: d.starts_at ?? null,
  venueName: d.venue_name ?? null,
  address: d.venue_address ?? null,
});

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

/**
 * `openEventId`: an event of the account to open (from «Os meus eventos» or the event's page),
 * on `openAtStep` when given.
 */
export default function Editor({ openEventId, openAtStep }: { openEventId?: string; openAtStep?: Step } = {}) {
  const router = useRouter();
  const [fonts, setFonts] = useState<FontSet>({});
  const [design, setDesign] = useState<Design | null>(null);
  const [fields, setFields] = useState<Field[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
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
  /** The room plan (Convidados → Planta). */
  const [floorPlan, setFloorPlan] = useState<FloorPlan | null>(null);
  /** A guest file chosen outside the import dialog (opens it on the preview). */
  const [importInitial, setImportInitial] = useState<{ raw: RawTable; source: string } | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [restored, setRestored] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [guides, setGuides] = useState<Guides | null>(null);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [eventId, setEventId] = useState<string | null>(null);
  /** Unlinked on purpose: not saved to the account automatically. */
  const [localOnly, setLocalOnly] = useState(false);
  /** The invitation the automatic first save to the account was tried for. */
  const autoSaveTried = useRef<string | null>(null);
  /** Details from «Novo evento» while the invite is not in an account yet. */
  const [localDetails, setLocalDetails] = useState<Partial<EventDetails> | null>(null);
  /** The event asked for in the address, until it is open. */
  const openRequest = useRef(openEventId ?? null);
  /** The open project's name (also the event's name once saved to the account). */
  const [eventName, setEventName] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const projectIdRef = useRef<string | null>(null);
  const [guestView, setGuestView] = useState<"list" | "invite">("list");
  /** The left panel folded away, to give the list and the room plan more room. */
  const [panelHidden, setPanelHidden] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [alsoDeleteEvent, setAlsoDeleteEvent] = useState(false);
  /** Personal link token per guest id, once fetched from the server. */
  const [linkTokens, setLinkTokens] = useState<Record<string, string>>({});
  const [step, setStep] = useState<Step>("design");
  const [mobileOk, setMobileOk] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const outRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const guestFileRef = useRef<HTMLInputElement>(null);
  const imageFileRef = useRef<HTMLInputElement>(null);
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
  // "Nr de convidados": an empty cell counts from the name ("João e Maria" → 2), on screen and on paper.
  const seatsCol = guests ? seatsColumn(guests.columns) : null;
  const seatsNameCol = useMemo(() => {
    if (!guests || !seatsCol) return null;
    const table = tableColumn(guests.columns);
    const named = fields.find((f) => f.kind === "text" && f.column && f.column !== LINK_COLUMN && f.column !== seatsCol && f.column !== table);
    return named?.column ?? suggestColumn("Nome", guests.columns) ?? guests.columns.find((c) => c !== seatsCol && c !== table) ?? null;
  }, [guests, seatsCol, fields]);
  const outputGuests = useMemo<GuestList | null>(() => {
    if (!guests || !seatsCol) return guests;
    return { ...guests, rows: guests.rows.map((r) => ({ ...r, [seatsCol]: String(seatsFor(r, seatsCol, seatsNameCol)) })) };
  }, [guests, seatsCol, seatsNameCol]);
  const previewRow: Row | null = outputGuests?.rows[previewAt] ?? null;
  const previewToken = guests ? linkTokens[guests.ids[previewAt]] : undefined;
  // The previewed guest plus their link (real once fetched, otherwise a same-length placeholder).
  const viewRow = useMemo(
    () => (previewRow ? { ...previewRow, [LINK_COLUMN]: previewToken ? `${origin()}/r/${previewToken}` : placeholderLink(origin()) } : null),
    [previewRow, previewToken],
  );
  const needsLinks = fields.some((f) => f.kind === "qr" || f.link || f.column === LINK_COLUMN);
  // «Mesa» is offered as an element once the list says where people sit.
  const listTableCol = guests ? tableColumn(guests.columns) : null;
  const firstTable = listTableCol ? (guests!.rows.find((r) => (r[listTableCol] ?? "").trim())?.[listTableCol] ?? "").trim() : "";
  const stale =
    output !== null && (output.fields !== fields || output.design !== design || output.row !== previewRow);
  const mappedColumns = fields.flatMap((f) => (f.column ? [f.column] : []));
  // The field used to name guests in the switcher: the selected one if mapped, else the first mapped.
  // Texts showing the table or the number of people are never "the name".
  const notNameColumns = new Set(guests ? [tableColumn(guests.columns), seatsColumn(guests.columns)].filter((c): c is string => !!c) : []);
  const isNameSource = (f: Field | null) =>
    !!f && f.kind === "text" && !!f.column && f.column !== LINK_COLUMN && !notNameColumns.has(f.column);
  const nameField = (isNameSource(selected) ? selected : null) ?? fields.find(isNameSource) ?? null;
  const guestName = (row: Row, i: number) =>
    (nameField ? fieldValue(nameField, row) : Object.values(row).find(Boolean)) || `Convidado ${i + 1}`;

  // Information messages disappear after a few seconds; errors stay until closed.
  useEffect(() => {
    if (notice?.kind !== "info") return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // Load all fonts once.
  useEffect(() => {
    Promise.all(FONTS.map((f) => loadFont(f.id)))
      .then((list) => setFonts(Object.fromEntries(list.map((l) => [l.id, l]))))
      .catch((e: Error) => setNotice({ kind: "error", text: e.message }));
  }, []);

  /** Puts a project's saved work into the editor (or an empty editor). Returns what it loaded. */
  const loadIntoEditor = useCallback((project: SavedProject | null, savedDesign: Design | null, name: string) => {
    const fs = project ? project.fields.map(withFieldDefaults) : [];
    const g = project?.guests ? withIds(project.guests) : null;
    savedDesignRef.current = savedDesign;
    skipHistoryRef.current = true; // the loaded state is the starting point, not an undo step
    historyRef.current = { past: [], future: [], stable: fs };
    setHistoryCounts({ undo: 0, redo: 0 });
    nextId.current = 1 + Math.max(0, ...fs.map((f) => Number(f.id.slice(1)) || 0));
    setDesign(savedDesign);
    setFields(fs);
    setGuests(g);
    setFloorPlan(cleanPlan(project?.floorPlan));
    setPreviewIndex(project?.previewIndex ?? 0);
    setEventId(project?.eventId ?? null);
    setLocalOnly(!!project?.localOnly);
    setLocalDetails(project?.details ?? null);
    autoSaveTried.current = null;
    setEventName(name);
    setSelectedId(null);
    setOutput(null);
    setCompare("off");
    setLinkTokens({});
    setGuestView("list");
    setStep(!savedDesign ? "design" : g || !fs.length ? "guests" : "design");
    setSaveState(project ? { kind: "saved", at: project.savedAt } : { kind: "idle" });
    return { fields: fs, guests: g };
  }, []);

  // Bring back the work saved in this browser (the project that was open last).
  useEffect(() => {
    loadWorkspace()
      .then((w) => {
        projectIdRef.current = w.activeId;
        setProjects(w.projects);
        setProjectId(w.activeId);
        const name = w.projects.find((p) => p.id === w.activeId)?.name ?? "Convite 1";
        loadIntoEditor(w.project, w.design, name);
        if (w.design || w.project?.fields.length || w.project?.guests) {
          setNotice({ kind: "info", text: `Recuperámos «${name}» (guardado ${formatSavedAt(w.project?.savedAt ?? Date.now())}).` });
        }
      })
      .catch(() => setNotice({ kind: "error", text: "Não foi possível ler o trabalho guardado neste navegador." }))
      .finally(() => setRestored(true));
  }, [loadIntoEditor]);

  // Save the design file only when it changes (it can be large).
  useEffect(() => {
    if (!restored || design === savedDesignRef.current) return;
    savedDesignRef.current = design;
    const id = projectIdRef.current;
    if (id) saveDesign(id, design).catch(() => setSaveState({ kind: "error" }));
  }, [design, restored]);

  const flushSave = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const data = pendingRef.current;
    const id = projectIdRef.current;
    if (!data || !id) return;
    pendingRef.current = null;
    try {
      const at = await saveProject(id, data);
      setSaveState({ kind: "saved", at });
      setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, updatedAt: at } : p)));
    } catch {
      setSaveState({ kind: "error" });
    }
  }, []);

  // Save fields and guests 1 s after the last change.
  useEffect(() => {
    if (!restored) return;
    pendingRef.current = { fields, guests, guestImport: null, previewIndex, eventId, eventName, floorPlan, localOnly, details: localDetails };
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flushSave, 1000);
  }, [fields, guests, floorPlan, previewIndex, eventId, eventName, localOnly, localDetails, restored, flushSave]);

  // Save straight away when the tab is hidden or closed; warn if a save is still pending.
  useEffect(() => {
    const onVisibility = () => document.visibilityState === "hidden" && void flushSave();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRef.current) {
        void flushSave();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    const onHide = () => void flushSave();
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flushSave]);

  async function startOver() {
    if (!window.confirm("Apagar o design, os textos e a lista de convidados deste convite?")) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    pendingRef.current = null;
    try {
      if (projectIdRef.current) await clearProject(projectIdRef.current);
    } catch {
      setNotice({ kind: "error", text: "Não foi possível apagar o trabalho guardado." });
      return;
    }
    loadIntoEditor(null, null, eventName || "Convite");
    setNotice(null);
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
      fields.flatMap((f) => [
        [f.id, f.kind === "qr" ? fieldValue(f, viewRow) || placeholderLink(origin()) : fieldValue(f, viewRow)],
        ...(f.link
          ? [[linkKey(f.id), ((l: string) => (f.link === "gifts" ? giftsUrl(l) : l))(viewRow?.[LINK_COLUMN] || placeholderLink(origin()))]]
          : f.href !== undefined
            ? [[linkKey(f.id), customUrl(f.href)]]
          : f.map !== undefined
            ? [[linkKey(f.id), mapUrl(f.map)]]
            : f.whatsapp
              ? [[linkKey(f.id), waUrl(f.whatsapp, viewRow)]]
              : []),
      ]),
    );

  const account = useAccountSync({ restored, eventId, setEventId, design, fields, guests, nameOf: guestName });
  // Each guest's own link exists once the invite is saved in the account.
  const hasLinks = !!(account.userId && eventId);
  // The venue from the account event's settings, for «Local» (only while that event is open here).
  const [eventVenue, setEventVenue] = useState<{ eventId: string; map: string; type?: string; when?: TemplateEvent } | null>(null);
  const accountEvent = hasLinks && eventVenue?.eventId === eventId ? eventVenue : null;
  // Before the account, the place typed in «Novo evento» serves the same purpose.
  const eventMap = accountEvent
    ? accountEvent.map
    : localDetails
      ? eventMapOf({ map_url: localDetails.map_url ?? null, venue_name: localDetails.venue_name ?? null, venue_address: localDetails.venue_address ?? null })
      : "";
  /** The event's date and place, which templates write in place of their samples. */
  const templateEvent = accountEvent ? (accountEvent.when ?? null) : localDetails ? templateEventOf(localDetails) : null;
  /** The kind of event, to show the templates that suit it first. */
  const eventTypeId = accountEvent?.type ?? localDetails?.type ?? null;
  useEffect(() => {
    if (!account.userId || !eventId) return;
    let live = true;
    loadEventDetails(eventId).then(
      (d) => live && setEventVenue({ eventId, map: eventMapOf(d), type: d.type, when: templateEventOf(d) }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [account.userId, eventId]);

  // How many gifts the event's list has: «Lista de presentes» is offered once there is one.
  // Read again when the user comes back to the tab (the list is made on its own page).
  const [gifts, setGifts] = useState<{ eventId: string; count: number } | null>(null);
  const giftCount = hasLinks && gifts?.eventId === eventId ? gifts.count : 0;
  useEffect(() => {
    if (!account.userId || !eventId) return;
    let live = true;
    const read = () =>
      countGifts(eventId).then(
        (count) => live && setGifts({ eventId, count }),
        () => {},
      );
    void read();
    const onVisible = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [account.userId, eventId]);

  /** Elementos → Adicionar is open. */
  const [adding, setAdding] = useState(false);

  async function saveToAccount() {
    if (!design) return;
    const name = eventName || localDetails?.name || design.name.replace(/\.[^.]+$/, "") || "O meu evento";
    setProjectName(name);
    setLocalOnly(false);
    if (await account.saveToAccount(name, localDetails)) setLocalDetails(null);
  }

  // Signed in, the invite goes to the account by itself as soon as it has a design: one place
  // where the work is saved, no button to remember. Tried once per invitation; if it fails
  // (the account already has 2 events, no connection…) the top bar offers to try again.
  useEffect(() => {
    if (!restored || !account.userId || !design || eventId || localOnly || !projectId || openRequest.current) return;
    if (autoSaveTried.current === projectId) return;
    autoSaveTried.current = projectId;
    void saveToAccount();
  });

  // /criar?evento=…: open that event of the account (once signed in and the browser's work is read).
  const openStarted = useRef(false);
  const lastOpenProp = useRef(`${openEventId}|${openAtStep}`);
  useEffect(() => {
    // Arriving again (the editor stays mounted between pages) with another event or step to open.
    const key = `${openEventId}|${openAtStep}`;
    if (!openEventId || key === lastOpenProp.current) return;
    lastOpenProp.current = key;
    openRequest.current = openEventId;
    openStarted.current = false;
  }, [openEventId, openAtStep]);
  useEffect(() => {
    const id = openRequest.current;
    if (!id || openStarted.current || !restored || account.userId === undefined) return;
    openStarted.current = true;
    window.history.replaceState(null, "", "/criar");
    const done = () => {
      openRequest.current = null;
    };
    if (!account.userId) return done(); // signed out: the event is not reachable here
    if (id === eventId) {
      if (openAtStep) setStep(openAtStep);
      return done();
    }
    void openFromAccount(id, openAtStep ?? "design").finally(done);
    // openFromAccount is a plain function (new each render); the refs say whether to run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, account.userId, eventId, openEventId, openAtStep]);

  /** Renames the open project (and its event in the account, if linked). */
  function setProjectName(name: string) {
    const clean = name.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!clean) return;
    setEventName(clean);
    const id = projectIdRef.current;
    if (id) void renameProject(id, clean).then(setProjects);
    if (account.userId && eventId) void renameEvent(eventId, clean).catch(() => {});
  }

  async function openFromAccount(id: string, step: Step = "generate") {
    // Already open in the other invitation? Just switch to it.
    for (const p of projects) {
      if (p.id === projectId) continue;
      const other = await loadProjectData(p.id);
      if (other.project?.eventId === id) {
        setDialog(null);
        await switchProject(p.id);
        setStep(step);
        return;
      }
    }
    // What is open now is replaced. That loses nothing when it is in the account (saved there
    // first) or empty. Work only in this browser moves aside to a new invitation if there is room.
    const unsaved = eventId !== id && !eventId && !!(design || guests || fields.length);
    if (eventId && eventId !== id) {
      await flushSave();
      await account.syncNow().catch(() => {});
    }
    if (unsaved) {
      if (projects.length < MAX_PROJECTS) {
        await flushSave();
        const created = await createProject();
        setProjects(created.projects);
        projectIdRef.current = created.activeId;
        setProjectId(created.activeId);
      } else if (
        !window.confirm(`Abrir este evento em «${eventName ?? "este convite"}»? O que está aberto agora só está neste navegador e é substituído.`)
      ) {
        return;
      }
    }
    setDialog(null);
    setNotice({ kind: "info", text: "A abrir o evento…" });
    try {
      const [r, details] = await Promise.all([openEvent(id), loadEventDetails(id)]);
      if (projectIdRef.current) await saveDesign(projectIdRef.current, r.design);
      const loaded = loadIntoEditor(
        { version: 1, savedAt: Date.now(), fields: r.fields, guests: r.guests, guestImport: null, previewIndex: 0, eventId: id },
        r.design,
        details.name,
      );
      setProjectName(details.name);
      setEventVenue({ eventId: id, map: eventMapOf(details), type: details.type, when: templateEventOf(details) });
      setStep(r.design ? step : "design");
      account.markSynced(id, r.design, loaded.fields, loaded.guests);
      setNotice({ kind: "info", text: `Evento «${details.name}» aberto.` });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  }

  // ---- projects (up to two invitations) ----
  async function switchProject(id: string) {
    await flushSave();
    if (account.userId && eventId) await account.syncNow().catch(() => {});
    await setActiveProject(id);
    const { project, design: d } = await loadProjectData(id);
    projectIdRef.current = id;
    setProjectId(id);
    const name = projects.find((p) => p.id === id)?.name ?? "Convite";
    const loaded = loadIntoEditor(project, d, name);
    if (project?.eventId) account.markSynced(project.eventId, d, loaded.fields, loaded.guests);
    setNotice({ kind: "info", text: `Aberto: «${name}».` });
  }

  async function newProject() {
    try {
      await flushSave();
      if (account.userId && eventId) await account.syncNow().catch(() => {});
      const created = await createProject();
      setProjects(created.projects);
      projectIdRef.current = created.activeId;
      setProjectId(created.activeId);
      loadIntoEditor(null, null, created.projects.find((p) => p.id === created.activeId)?.name ?? "Convite");
      setNotice({ kind: "info", text: "Novo convite criado. Comece por escolher o design." });
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof ProjectLimitError ? e.message : "Não foi possível criar o convite." });
    }
  }

  async function deleteCurrentProject() {
    const id = projectIdRef.current;
    if (!id) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    pendingRef.current = null;
    if (alsoDeleteEvent && eventId) {
      try {
        await deleteEvent(eventId);
      } catch (e) {
        setNotice({ kind: "error", text: (e as Error).message });
        return;
      }
    }
    const next = await deleteProject(id);
    setProjects(next.projects);
    projectIdRef.current = next.activeId;
    setProjectId(next.activeId);
    const { project, design: d } = await loadProjectData(next.activeId);
    const loaded = loadIntoEditor(project, d, next.projects.find((p) => p.id === next.activeId)?.name ?? "Convite 1");
    if (project?.eventId) account.markSynced(project.eventId, d, loaded.fields, loaded.guests);
    setDialog(null);
    setAlsoDeleteEvent(false);
    setNotice({ kind: "info", text: "Convite apagado." });
  }

  function unlinkFromAccount() {
    if (!window.confirm("Desligar este trabalho da conta? O evento continua guardado na conta; as próximas alterações ficam só neste navegador.")) return;
    setEventId(null);
    setLocalOnly(true);
    setLinkTokens({});
  }

  /** Rows for batch generation: adds each guest's personal link when the design uses it. */
  async function prepareRows(): Promise<Row[]> {
    if (!guests || !outputGuests) return [];
    if (!needsLinks) return outputGuests.rows;
    if (!account.userId || !eventId) {
      throw new Error("Este design tem um QR code ou link: guarde primeiro o evento na conta (secção “Conta”, à esquerda).");
    }
    const tokens = await account.getLinkTokens();
    setLinkTokens(tokens);
    return outputGuests.rows.map((r, i) => {
      const t = tokens[guests.ids[i]];
      return { ...r, [LINK_COLUMN]: t ? `${origin()}/r/${t}` : "" };
    });
  }

  /** The "Texto" button: a new text in the middle, or the first free spot below it (never on top of another). */
  const addTextField = () => {
    if (!design) return;
    const w = Math.min(240, design.widthPt * 0.7);
    const h = 44;
    const cx = design.widthPt / 2;
    const overlaps = (cy: number) =>
      fields.some((f) => cx - w / 2 < f.x + f.w && cx + w / 2 > f.x && cy - h / 2 < f.y + f.h && cy + h / 2 > f.y);
    const start = design.heightPt * 0.45;
    let cy = start;
    for (let i = 0; overlaps(cy) && i < 40; i++) {
      cy += h / 2;
      if (cy > design.heightPt - h / 2) cy = h / 2 + (i % 4) * 6;
    }
    addField(cx, overlaps(cy) ? start : cy);
    setCompare("off");
  };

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

  /** "Válido para 2 pessoas": a text from the Pessoas column (added to the list if missing). */
  const addPeopleField = () => {
    if (!design) return;
    let column = guests ? seatsColumn(guests.columns) : null;
    if (!column) {
      column = SEATS_COLUMN;
      const base: GuestList = guests ?? { columns: ["Nome", TABLE_COLUMN], rows: [], ids: [] };
      setGuests({ ...base, columns: [...base.columns, column], rows: base.rows.map((r) => ({ ...r, [column!]: "" })) });
    }
    const w = Math.min(220, design.widthPt * 0.6);
    const h = 24;
    const n = nextId.current++;
    const field = withFieldDefaults({
      id: `f${n}`,
      label: "Nr de convidados",
      text: "2",
      column,
      icon: "people",
      prefix: "Válido para ",
      suffix: " pessoas",
      suffixOne: " pessoa",
      x: (design.widthPt - w) / 2,
      y: Math.min(design.heightPt - h - 24, design.heightPt * 0.62),
      w,
      h,
      fontId: "prata",
      maxSize: 13,
      minSize: 8,
      color: "#3b2f2f",
      align: "center",
    });
    markStep();
    setFields((fs) => [...fs, field]);
    setSelectedId(field.id);
    setCompare("off");
    setNotice({
      kind: "info",
      text: `Na lista, a coluna «${column}» diz para quantas pessoas é cada convite. Se ficar vazia, conta-se pelo nome: «João e Maria» são 2.`,
    });
  };

  /**
   * Link, Local, WhatsApp, custom links and the gift list: their own text with a link behind
   * it, centred near the bottom, the icon before the text.
   */
  const addOwnText = (over: Partial<Field> & Pick<Field, "label" | "text">, place: { w: number; y: number; maxSize?: number; minSize?: number }, notice?: string) => {
    if (!design) return;
    const w = Math.min(place.w, design.widthPt * 0.7);
    const h = 24;
    const field = withFieldDefaults({
      id: `f${nextId.current++}`,
      iconMode: "both",
      x: (design.widthPt - w) / 2,
      y: Math.max(0, Math.min(design.heightPt - h - 28, design.heightPt * place.y)),
      w,
      h,
      fontId: "prata",
      maxSize: place.maxSize ?? 12,
      minSize: place.minSize ?? 8,
      color: "#7b2142",
      align: "center",
      ...over,
    });
    markStep();
    setFields((fs) => [...fs, field]);
    setSelectedId(field.id);
    setCompare("off");
    if (notice) setNotice({ kind: "info", text: notice });
  };

  /** A text of your choice ("Confirmar presença") with each guest's personal link behind it. */
  const addLinkField = () =>
    addOwnText(
      { label: "Link", text: "Confirmar presença", link: true },
      { w: 200, y: 0.93, maxSize: 13 },
      "Escreva o texto que quiser. No PDF, tocar nele abre a página pessoal de cada convidado.",
    );

  /** «Lista de presentes»: opens the guest's own page of the gift list. */
  const addGiftsField = () =>
    addOwnText(
      { label: "Lista de presentes", text: "Lista de presentes", link: "gifts" },
      { w: 200, y: 0.88 },
      "No PDF, tocar nele abre a lista de presentes na página de cada convidado, onde escolhe o que oferece.",
    );

  /** A link of the user's own (website, photos, a video…), with the icon they choose. */
  const addCustomLinkField = () => addOwnText({ label: "Outro link", text: "Ver mais", href: "" }, { w: 180, y: 0.9 });

  /** "Ver no mapa": a text with the venue's map behind it (Google Maps link or address). */
  const addVenueField = () => addOwnText({ label: "Local", text: "Ver no mapa", map: eventMap }, { w: 200, y: 0.86 });

  /** Event settings saved: the name follows, and «Local» elements still without a place get the event's. */
  function onEventSaved(d: EventDetails) {
    setProjectName(d.name);
    if (!eventId) return;
    const map = eventMapOf(d);
    setEventVenue({ eventId, map, type: d.type, when: templateEventOf(d) });
    if (map && fields.some((f) => f.map !== undefined && !f.map.trim())) {
      markStep();
      setFields((fs) => fs.map((f) => (f.map !== undefined && !f.map.trim() ? { ...f, map } : f)));
    }
  }

  /** «Confirmar presença por WhatsApp»: opens a chat with the hosts, the message written for each guest. */
  const addWhatsAppField = () => {
    const nameCol = guests ? (suggestColumn("Nome", guests.columns) ?? guests.columns[0]) : "Nome";
    addOwnText(
      { label: "WhatsApp", text: "Confirmar presença por WhatsApp", whatsapp: { phone: "", message: DEFAULT_MESSAGE.replace("{Nome}", `{${nameCol}}`) } },
      { w: 230, y: 0.9, minSize: 7 },
    );
  };

  /** "Mesa 4": the guest's table, from the list. */
  const addTableField = () => {
    if (!design || !listTableCol) return;
    const w = Math.min(160, design.widthPt * 0.5);
    const h = 24;
    const numbered = /^\d+[a-z]?$/i.test(firstTable);
    const field = withFieldDefaults({
      id: `f${nextId.current++}`,
      label: "Mesa",
      text: firstTable || "4",
      column: listTableCol,
      icon: "table",
      prefix: "Mesa ",
      x: (design.widthPt - w) / 2,
      y: Math.min(design.heightPt - h - 24, design.heightPt * 0.7),
      w,
      h,
      fontId: "prata",
      maxSize: 13,
      minSize: 8,
      color: "#3b2f2f",
      align: "center",
    });
    markStep();
    setFields((fs) => [...fs, field]);
    setSelectedId(field.id);
    setCompare("off");
    if (!numbered && firstTable) setNotice({ kind: "info", text: `Antes do valor está «Mesa ». Se as mesas têm nomes, apague-o em «Mais opções».` });
  };

  /** What «Adicionar» offers; `off` says why an element can't be added yet. */
  const accountOff = hasLinks ? null : "Depois de guardar o convite na conta";
  const addable: AddOptionProps[] = [
    { name: "Texto", hint: "O nome do convidado ou um texto seu", icon: <Type size={17} />, onPick: addTextField },
    { name: "Imagem", hint: "Logótipo, monograma ou fotografia", icon: <ImageIcon size={17} />, onPick: () => imageFileRef.current?.click() },
    { name: "Local", hint: "«Ver no mapa»: abre o Google Maps", icon: <MapPin size={17} />, onPick: addVenueField },
    { name: "WhatsApp", hint: "«Confirmar presença»: abre o WhatsApp com a mensagem", icon: <WhatsAppLogo size={17} />, onPick: addWhatsAppField },
    { name: "Mesa", hint: "«Mesa 4»: a mesa de cada convidado", icon: <Armchair size={17} />, onPick: addTableField, off: firstTable ? null : "Quando a lista tiver mesas" },
    {
      name: "Nr convidados",
      hint: "«Válido para 2 pessoas»",
      icon: <UsersRound size={17} />,
      onPick: addPeopleField,
      off: seatsCol ? null : "Com a coluna «Nr de convidados» na lista",
    },
    { name: "QR code", hint: "Abre a página de cada convidado", icon: <QrCode size={17} />, onPick: addQrField, off: accountOff },
    { name: "Link", hint: "«Confirmar presença», com o link de cada um", icon: <UserCheck size={17} />, onPick: addLinkField, off: accountOff },
    {
      name: "Lista de presentes",
      hint: "Cada convidado escolhe o que oferece",
      icon: <Gift size={17} />,
      onPick: addGiftsField,
      off: accountOff ?? (giftCount ? null : "Depois de criar a lista (menu da conta → Lista de presentes)"),
    },
    { name: "Outro link", hint: "Um link seu (site, fotos, vídeo…) com o ícone que quiser", icon: <LinkIcon size={17} />, onPick: addCustomLinkField },
  ];

  /** A picture (logo, monogram, photo), the same on every invite. */
  async function addImageField(file: File) {
    if (!design) return;
    try {
      const img = await readPlacedImage(file);
      const w = Math.min(design.widthPt * 0.3, design.heightPt * 0.3 * img.ratio);
      const h = w / img.ratio;
      const n = nextId.current++;
      const field = withFieldDefaults({
        id: `f${n}`,
        kind: "image",
        label: "Imagem",
        text: "",
        image: img.dataUrl,
        imageRatio: img.ratio,
        x: (design.widthPt - w) / 2,
        y: Math.max(12, design.heightPt * 0.12),
        w,
        h,
        fontId: DEFAULT_FONT_ID,
        maxSize: 12,
        minSize: 6,
        color: "#000000",
        align: "center",
      });
      markStep();
      setFields((fs) => [...fs, field]);
      setSelectedId(field.id);
      setCompare("off");
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    }
  }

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
      if (step === "guests" && guestView === "list") return; // the guest table and the room plan handle their own keys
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
      const nudge = e.shiftKey ? 10 : 1;
      const d: Record<string, [number, number]> = {
        ArrowLeft: [-nudge, 0],
        ArrowRight: [nudge, 0],
        ArrowUp: [0, -nudge],
        ArrowDown: [0, nudge],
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
  }, [selectedId, design, dialog, undo, redo, duplicateField, commitHistory, compare, step, guestView]);

  /**
   * Points fields at matching columns, and makes sure the guest's name shows on the
   * invitation: links the first text field to the name column, or adds a name field.
   */
  function withNameMapping(fs: Field[], columns: string[], nameCol?: string): Field[] {
    const col = nameCol ?? suggestColumn("Nome", columns) ?? columns[0];
    let next = fs.map((f) => {
      if (f.kind !== "text" || ownText(f) || f.fixed) return f;
      const column = f.column && (columns.includes(f.column) || f.column === LINK_COLUMN) ? f.column : suggestColumn(f.label, columns);
      return column === f.column ? f : { ...f, column };
    });
    // Texts for the table or the number of people don't show the name: they don't count here.
    const extra = new Set([tableColumn(columns), seatsColumn(columns)].filter((c): c is string => !!c && c !== col));
    if (!col || next.some((f) => f.kind === "text" && f.column && f.column !== LINK_COLUMN && !extra.has(f.column))) return next;
    const firstText = next.find((f) => f.kind === "text" && !f.column && !ownText(f) && !f.fixed);
    if (firstText) return next.map((f) => (f.id === firstText.id ? { ...f, column: col } : f));
    if (!design) return next;
    const w = Math.min(240, design.widthPt * 0.7);
    const h = 44;
    next = [
      ...next,
      withFieldDefaults({
        id: `f${nextId.current++}`,
        label: "Nome",
        text: "",
        column: col,
        x: (design.widthPt - w) / 2,
        y: design.heightPt * 0.45 - h / 2,
        w,
        h,
        fontId: DEFAULT_FONT_ID,
        maxSize: 30,
        minSize: 10,
        color: "#3b2f2f",
        align: "center",
      }),
    ];
    return next;
  }

  /** The column that holds each guest's name. */
  const listNameColumn = guests
    ? (fields.find(isNameSource)?.column ?? suggestColumn("Nome", guests.columns) ?? guests.columns.find((c) => !notNameColumns.has(c)) ?? guests.columns[0])
    : "Nome";

  /** A new guest list from the table or an import; makes sure the name shows on the invitation. */
  function changeGuests(input: GuestList | null) {
    const sc = input ? seatsColumn(input.columns) : null;
    const list =
      input && sc && input.rows.some((r) => (r[sc] ?? "") !== cleanSeats(r[sc]))
        ? { ...input, rows: input.rows.map((r) => ((r[sc] ?? "") === cleanSeats(r[sc]) ? r : { ...r, [sc]: cleanSeats(r[sc]) })) }
        : input;
    const columnsChanged = !guests || !list || list.columns.join("\u0000") !== guests.columns.join("\u0000");
    // Also when the first guest arrives (the columns may already exist, e.g. after adding "Nr de convidados").
    const firstGuest = !!list && list.rows.length > 0 && (guests?.rows.length ?? 0) === 0;
    setGuests(list);
    if (list && (columnsChanged || firstGuest)) {
      const mapped = withNameMapping(fields, list.columns, list.columns.includes(listNameColumn) ? listNameColumn : undefined);
      if (mapped.length !== fields.length || mapped.some((f, i) => f !== fields[i])) {
        markStep();
        setFields(mapped);
      }
    }
  }

  function renameColumn(from: string, to: string) {
    if (!guests) return;
    setGuests({
      ...guests,
      columns: guests.columns.map((c) => (c === from ? to : c)),
      rows: guests.rows.map((r) => {
        const { [from]: value, ...rest } = r;
        return { ...rest, [to]: value ?? "" };
      }),
    });
    if (fields.some((f) => f.column === from || f.showIf?.column === from)) {
      markStep();
      setFields((fs) =>
        fs.map((f) => ({
          ...f,
          column: f.column === from ? to : f.column,
          showIf: f.showIf?.column === from ? { ...f.showIf, column: to } : f.showIf,
        })),
      );
    }
  }

  function deleteColumn(column: string) {
    if (!guests || guests.columns.length < 2) return;
    setGuests({
      ...guests,
      columns: guests.columns.filter((c) => c !== column),
      rows: guests.rows.map((r) => {
        const rest = { ...r };
        delete rest[column];
        return rest;
      }),
    });
    if (fields.some((f) => f.column === column || f.showIf?.column === column)) {
      markStep();
      // A text loses its column; an element shown "only on some" by that column goes back to every invite.
      setFields((fs) =>
        fs.map((f) => ({ ...f, column: f.column === column ? null : f.column, showIf: f.showIf?.column === column ? null : f.showIf })),
      );
    }
  }

  function importDone(list: GuestList, summary: { added: number; duplicates: number; replaced: boolean }) {
    const before = summary.replaced ? 0 : guestCount;
    changeGuests(list);
    setPreviewIndex(before);
    setDialog(null);
    setImportInitial(null);
    setStep("guests");
    setGuestView("list");
    const word = summary.added === 1 ? "convidado" : "convidados";
    setNotice({
      kind: "info",
      text: `${summary.added} ${word} ${summary.replaced ? (summary.added === 1 ? "importado" : "importados") : summary.added === 1 ? "juntado à lista" : "juntados à lista"}.${
        summary.duplicates ? ` ${summary.duplicates} ${summary.duplicates === 1 ? "nome repetido ficou" : "nomes repetidos ficaram"} de fora.` : ""
      }`,
    });
  }

  async function openGuestFile(file: File) {
    try {
      const raw = parseFile(new Uint8Array(await file.arrayBuffer()));
      setImportInitial({ raw, source: file.name });
      setStep("guests");
      setDialog("import");
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message || "Não foi possível ler a lista." });
    }
  }

  const openStep = (s: Step) => {
    setStep(s);
    if (s === "guests") setGuestView("list");
  };

  const isGuestFile = (f: File) => /\.(csv|txt|tsv|xlsx|xls|ods)$/i.test(f.name);

  async function openFile(file: File) {
    setNotice(null);
    try {
      const d = await loadDesign(file);
      setDesign(d);
      setStep("design");
      setOutput(null);
      setCompare("off");
      if (d.pageCount > 1) setNotice({ kind: "info", text: `O PDF tem ${d.pageCount} páginas; está a usar a primeira.` });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message || "Não foi possível abrir o ficheiro." });
    }
  }

  /** A standard template, or one the team added in the admin area. */
  function openTemplate(d: Design & { pageCount: number }, texts?: Omit<Field, "id">[]) {
    setNotice(null);
    // The previous template's elements go; the user's own (QR, links, images…) stay.
    const kept = fields.filter((f) => !f.fromTemplate);
    let next = [...kept, ...(texts ?? []).map((t) => withFieldDefaults({ ...t, id: `f${nextId.current++}` }))];
    // A name element of the user's own wins over the template's.
    if (texts?.length && kept.some((f) => isNameSource(f) || (f.kind === "text" && !f.column && !ownText(f) && f.label === "Nome"))) {
      next = next.filter((f) => !(f.fromTemplate && !f.fixed));
    }
    if (guests) next = withNameMapping(next, guests.columns, guests.columns.includes(listNameColumn) ? listNameColumn : undefined);
    markStep();
    setFields(next);
    setSelectedId(null);
    setDesign(d);
    setStep("design");
    setOutput(null);
    setCompare("off");
    setDialog(null);
  }

  async function loadSample() {
    setNotice(null);
    try {
      const bytes = await makeSamplePdf(fonts);
      setDesign(await designFromPdfBytes(bytes, "exemplo.pdf"));
      setStep("design");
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
      const bytes = await generatePdf(design, fieldsFor(fields, previewRow), fonts, previewValues());
      const url = URL.createObjectURL(new Blob([bytes.slice()], { type: "application/pdf" }));
      setOutput({ url, bytes, fields, design, row: previewRow });
      setCompare("difference");
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  /** Downloads the invitation exactly as it is on screen: this guest's, or the design with its texts when there is no list. */
  async function downloadCurrent() {
    if (!design) return;
    setDownloading(true);
    setNotice(null);
    try {
      const bytes = await generatePdf(design, fieldsFor(fields, previewRow), fonts, previewValues());
      const who = previewRow ? guestName(previewRow, previewAt) : design.name.replace(/\.[^.]+$/, "");
      const base = `convite-${who}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
      downloadBytes(bytes, `${base}.pdf`, "application/pdf");
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setDownloading(false);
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
    if (selectedId) setSelectedId(null); // a single click only selects or deselects: nothing is added by mistake
  };

  /** Double-click on an empty spot (Textos step): a text exactly there. */
  const onPageDoubleClick = (e: ReactMouseEvent) => {
    if (e.target !== e.currentTarget || step !== "design" || compare !== "off") return;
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
      const pic = fields.find((f) => f.id === d.id);
      if (pic?.kind === "image" && pic.imageRatio && !e.shiftKey) {
        // A picture keeps its proportions (Shift to stretch the box freely).
        const r = pic.imageRatio;
        w = Math.min(w, (page.h - d.orig.y) * r);
        h = w / r;
        setGuides(null);
        updateField(d.id, { w, h });
        return;
      }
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
  const stepDone: Record<Step, boolean> = {
    design: !!design && fields.length > 0,
    guests: guestCount > 0,
    generate: false,
  };
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const nextStep = STEPS[stepIndex + 1]?.id;
  const selectedSample = selected ? (selected.kind === "qr" ? "" : fieldValue(selected, viewRow)) : "";

  const panelTitle: Record<Step, [string, string]> = {
    design: ["O seu convite", "O design e o que se escreve nele: o nome, a mesa, um QR code…"],
    guests: ["Convidados", "Cada linha da lista é um convite."],
    generate: ["Enviar", "Um PDF para cada convidado, e o link pessoal para responder."],
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-linen text-ink">
      <TopBar
        hasDesign={!!design}
        step={step}
        done={stepDone}
        onStep={openStep}
        projectSwitcher={
          <ProjectSwitcher
            projects={projects}
            activeId={projectId}
            onSwitch={(id) => void switchProject(id)}
            onNew={() => {
              // Signed in, a new invitation is a new event of the account: its guided start.
              if (account.userId) void flushSave().then(() => router.push("/eventos/novo"));
              else void newProject();
            }}
            onRename={() => {
              setRenameValue(eventName ?? "");
              setDialog("rename");
            }}
            onDelete={() => {
              setAlsoDeleteEvent(false);
              setDialog("delete-project");
            }}
          />
        }
        canUndo={historyCounts.undo > 0}
        canRedo={historyCounts.redo > 0}
        onUndo={undo}
        onRedo={redo}
        localSavedAt={saveState.kind === "saved" ? saveState.at : null}
        localError={saveState.kind === "error"}
        userId={account.userId}
        email={account.email}
        eventId={eventId}
        eventName={eventName}
        sync={account.status}
        onSaveToAccount={saveToAccount}
        onRetrySync={() => void account.syncNow()}
        onEventDetails={() => setDialog("event")}
        onUnlink={unlinkFromAccount}
        localOnly={localOnly}
      />

      {notice && (
        <div
          role="status"
          className={`pointer-events-none fixed bottom-6 left-1/2 z-40 flex max-w-[min(640px,90vw)] -translate-x-1/2 items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-float ${
            notice.kind === "error" ? "bg-danger text-white" : "bg-ink text-paper"
          }`}
        >
          <span className="flex-1">{notice.text}</span>
          <button onClick={() => setNotice(null)} className="pointer-events-auto shrink-0 opacity-70 hover:opacity-100" aria-label="Fechar aviso">
            <X size={16} />
          </button>
        </div>
      )}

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
      <input
        ref={imageFileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        data-image-file
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void addImageField(f);
          e.target.value = "";
        }}
      />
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

      <div className="flex min-h-0 flex-1">
        {/* Left: the current step only */}
        {design && panelHidden && (
          <aside className="flex w-12 shrink-0 flex-col items-center border-r border-hairline bg-paper pt-4" data-left-panel="hidden">
            <button className={`${ui.icon} h-9 w-9`} onClick={() => setPanelHidden(false)} aria-label={`Mostrar o painel ${panelTitle[step][0]}`} title="Mostrar o painel">
              <PanelLeftOpen size={18} />
            </button>
            <span className="mt-4 text-[13px] font-medium text-muted [writing-mode:vertical-rl] rotate-180">{panelTitle[step][0]}</span>
          </aside>
        )}
        {design && !panelHidden && (
          <aside className="flex w-[300px] shrink-0 flex-col border-r border-hairline bg-paper" data-left-panel>
            <div className="flex items-start gap-2 px-6 pb-4 pt-6">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[28px] font-semibold leading-tight">{panelTitle[step][0]}</h2>
                <p className={`${ui.hint} mt-1`}>{panelTitle[step][1]}</p>
              </div>
              <button className={`${ui.icon} -mr-2 h-9 w-9 shrink-0`} onClick={() => setPanelHidden(true)} aria-label="Esconder o painel" title="Esconder o painel (mais espaço)">
                <PanelLeftClose size={18} />
              </button>
            </div>

            <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6">
              {step === "design" && (
                <>
                  <section className="space-y-2" aria-label="Design">
                    <GroupTitle>Design</GroupTitle>
                    <div className="flex items-center gap-3 rounded-2xl border border-hairline bg-white p-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-wine-soft text-wine">
                        <FileText size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium" title={design.name}>
                          {design.name}
                        </span>
                        <span className="block text-xs text-muted">
                          {toMm(design.widthPt)} × {toMm(design.heightPt)} mm{design.kind !== "pdf" ? ", imagem" : ""}
                        </span>
                      </span>
                      <button onClick={() => fileRef.current?.click()} className={`${ui.ghost} shrink-0 px-2.5`} title="Escolher outro ficheiro">
                        <Upload size={15} /> Trocar
                      </button>
                    </div>
                    {design.kind !== "pdf" && (
                      <p className={ui.hint}>Para imprimir mais nítido, use o convite em PDF.</p>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <button onClick={() => setDialog("templates")} className={`${ui.ghost} px-2.5`} data-open-templates>
                        <LayoutTemplate size={15} /> Modelos
                      </button>
                      <button onClick={loadSample} disabled={!fontsReady} className="text-[13px] text-muted underline-offset-2 hover:text-ink hover:underline">
                        Usar o convite de exemplo
                      </button>
                    </div>
                  </section>

                  <section className="space-y-3 border-t border-hairline pt-4" aria-label="Elementos">
                  <div className="flex items-center justify-between gap-2">
                    <GroupTitle>Elementos{fields.length > 0 ? ` (${fields.length})` : ""}</GroupTitle>
                    <button
                      onClick={() => setAdding((v) => !v)}
                      aria-expanded={adding}
                      aria-label="Adicionar elemento"
                      className={`${adding ? ui.secondary : ui.primary} px-3 py-1.5 text-[13px]`}
                    >
                      {adding ? <X size={15} /> : <Plus size={15} />} {adding ? "Fechar" : "Adicionar"}
                    </button>
                  </div>
                  {adding && (
                    <div
                      className="pi-slide-in space-y-1 rounded-2xl border border-hairline bg-white p-1.5"
                      role="group"
                      aria-label="Elementos para adicionar"
                      onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
                    >
                      {addable.filter((o) => !o.off).map((o) => (
                        <AddOption key={o.name} {...o} onPick={() => (setAdding(false), o.onPick())} />
                      ))}
                      {addable.some((o) => o.off) && (
                        <>
                          <p className="px-2.5 pb-0.5 pt-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted">Ainda não disponíveis</p>
                          {addable.filter((o) => o.off).map((o) => (
                            <AddOption key={o.name} {...o} onPick={() => {}} />
                          ))}
                        </>
                      )}
                    </div>
                  )}
                  {fields.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-ink/15 p-5 text-center">
                      <MousePointerClick size={22} className="mx-auto text-wine" />
                      <p className="mt-2 text-sm font-medium">Toque em «Adicionar» e escolha «Texto» para pôr o nome</p>
                      <p className={`${ui.hint} mt-1`}>Depois arraste-o para o sítio certo. Duplo clique no convite também põe um texto onde clicar.</p>
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {fields.map((f) => {
                        const noMap = f.map !== undefined && !f.map.trim();
                        const noPhone = !!f.whatsapp && !waNumber(f.whatsapp.phone);
                        const noHref = f.href !== undefined && !customUrl(f.href);
                        const warn = f.kind === "qr" ? Math.min(f.w, f.h) < MIN_QR_PT : (f.kind === "text" && layouts[f.id]?.overflow) || noMap || noPhone || noHref;
                        const rule = f.showIf?.column ? (f.showIf.value ? `«${f.showIf.column}» = ${f.showIf.value}` : `com «${f.showIf.column}»`) : "";
                        const only = rule ? `, só ${rule}` : "";
                        const source =
                          (f.kind === "image"
                            ? rule
                              ? `Só ${rule}`
                              : "Igual em todos"
                            : f.map !== undefined
                              ? "Mapa do local"
                              : f.link === "gifts"
                              ? "Lista de presentes de cada um"
                              : f.href !== undefined
                              ? customUrl(f.href).replace(/^https?:\/\/(www\.)?/, "")
                              : f.whatsapp
                              ? `WhatsApp ${waNumber(f.whatsapp.phone) ? `+${waNumber(f.whatsapp.phone)}` : ""}`.trim()
                              : f.kind === "qr" || f.link || f.column === LINK_COLUMN
                              ? "Link pessoal"
                              : f.column
                                ? `Coluna «${f.column}»`
                                : "Texto fixo") + (f.kind === "image" ? "" : only);
                        return (
                          <li key={f.id}>
                            <button
                              onClick={() => {
                                setSelectedId(f.id);
                                setCompare("off");
                              }}
                              className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                                f.id === selectedId ? "border-wine bg-wine-soft" : "border-hairline bg-white hover:border-ink/20"
                              }`}
                            >
                              <span className={f.id === selectedId ? "text-wine" : "text-muted"}>
                                <FieldIcon kind={f.kind} icon={fieldIcon(f)} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">{f.label}</span>
                                <span className={`block truncate text-xs ${warn ? "text-danger" : "text-muted"}`}>
                                  {warn ? (f.kind === "qr" ? "Pequeno demais" : noMap ? "Falta o local no mapa" : noPhone ? "Falta o número de WhatsApp" : noHref ? "Falta o link" : "Não cabe na caixa") : source}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  </section>
                  <div className="border-t border-hairline pt-4">
                    <button onClick={downloadCurrent} disabled={!fontsReady || downloading} className={`${ui.ghost} w-full`} data-download-current>
                      {downloading ? <LoaderCircle size={16} className="animate-spin" /> : <FileDown size={16} />} Descarregar PDF
                    </button>
                    <p className={`${ui.hint} mt-1.5 text-center`}>
                      {previewRow ? "O convite que está a ver, como está agora." : "O convite como está agora, sem precisar da lista."}
                    </p>
                  </div>
                </>
              )}

              {step === "guests" && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-hairline bg-white p-4" data-guest-count={guestCount}>
                    <p className="flex items-baseline gap-2">
                      <span className="font-display text-[40px] font-semibold leading-none text-wine [font-variant-numeric:lining-nums]">{guestCount}</span>
                      <span className="text-sm font-medium">{guestCount === 1 ? "convidado" : "convidados"}</span>
                    </p>
                    <p className={`${ui.hint} mt-1`}>Cada linha é um convite.</p>
                  </div>
                  <Segmented<"list" | "invite">
                    label="Ver"
                    value={guestView}
                    onChange={setGuestView}
                    options={[
                      { value: "list", label: (<><List size={15} /> Lista</>) },
                      { value: "invite", label: (<><Eye size={15} /> Convite</>) },
                    ]}
                  />
                  <button onClick={() => setDialog("import")} className={`${ui.secondary} w-full`}>
                    <Upload size={16} /> Importar convidados
                  </button>
                  <button onClick={() => downloadBytes(guestTemplateWorkbook(), "modelo-convidados.xlsx", XLSX_MIME)} className={`${ui.ghost} w-full`}>
                    <Download size={16} /> Modelo Excel
                  </button>
                  <div className="rounded-2xl bg-linen/60 p-4 text-[13px] leading-relaxed text-ink/80">
                    <p className="font-semibold text-ink">Na lista</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4">
                      <li>Enter passa ao convidado seguinte.</li>
                      <li>Cole vários nomes de uma vez numa célula.</li>
                      <li>Clique no título de uma coluna para lhe mudar o nome.</li>
                      <li>Em «Mesas» vê quem fica em cada mesa e imprime o plano das mesas.</li>
                    </ul>
                  </div>
                </div>
              )}

              {step === "generate" && (
                <>
                  <ul className="space-y-2.5 text-sm">
                    {[
                      [fields.length > 0, "Convite", fields.length ? `${design.name}, ${fields.length} ${fields.length === 1 ? "elemento" : "elementos"}` : "Ainda sem elementos"],
                      [guestCount > 0, "Convidados", guestCount ? `${guestCount} na lista` : "Lista vazia"],
                    ].map(([ok, label, detail]) => (
                      <li key={label as string} className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? "bg-emerald-700 text-white" : "border border-hairline bg-white"}`}
                        >
                          {ok ? <Check size={12} strokeWidth={3} /> : null}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium">{label as string}</span>
                          <span className="block truncate text-xs text-muted">{detail as string}</span>
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="space-y-2 border-t border-hairline pt-4">
                    <p className="text-[13px] font-semibold text-ink">Os PDFs</p>
                    {guestCount > 0 && fields.length > 0 ? (
                      <>
                        <button onClick={() => setDialog("generate")} disabled={!fontsReady} className={`${ui.primary} w-full py-3 text-base`}>
                          <FileDown size={18} /> Gerar convites ({guestCount})
                        </button>
                        <button onClick={downloadCurrent} disabled={!fontsReady || downloading} className={`${ui.ghost} w-full`} data-download-current>
                          {downloading ? <LoaderCircle size={16} className="animate-spin" /> : <FileDown size={16} />} Descarregar só este
                        </button>
                      </>
                    ) : (
                      <button onClick={downloadCurrent} disabled={!fontsReady || downloading} className={`${ui.primary} w-full py-3 text-base`} data-download-current>
                        {downloading ? <LoaderCircle size={18} className="animate-spin" /> : <FileDown size={18} />} Descarregar o convite
                      </button>
                    )}
                    <button onClick={generate} disabled={!fontsReady || busy} className={`${ui.ghost} w-full`} title="Cria o PDF do convidado que está a ver e compara-o com o ecrã">
                      {busy ? <LoaderCircle size={16} className="animate-spin" /> : <ScanEye size={16} />} Verificar a impressão
                    </button>
                    <p className={ui.hint}>
                      {guestCount > 0 && fields.length > 0
                        ? "Um PDF por convidado, para imprimir ou enviar por WhatsApp ou email."
                        : "O convite como está agora. Junte a lista de convidados para ter um PDF com o nome de cada um."}
                    </p>
                  </div>

                  <div className="space-y-2 border-t border-hairline pt-4">
                    <p className="text-[13px] font-semibold text-ink">Link pessoal e respostas</p>
                    {account.userId && eventId ? (
                      <>
                        <a href={`/evento/${eventId}/respostas`} className={`${ui.secondary} w-full`}>
                          <Send size={16} /> Enviar por WhatsApp
                        </a>
                        <p className={ui.hint}>
                          Cada convidado recebe uma mensagem com o seu link, onde diz se vem. As respostas chegam a «Respostas».
                        </p>
                        <a href={`/evento/${eventId}/respostas`} className={`${ui.ghost} w-full`}>
                          <ListChecks size={16} /> Ver respostas
                        </a>
                        <button
                          onClick={() => setDialog("event")}
                          className="flex w-full items-center gap-3 rounded-2xl border border-hairline bg-white p-3 text-left hover:border-ink/20"
                        >
                          <CalendarHeart size={20} className="shrink-0 text-wine" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{eventName}</span>
                            <span className="block text-xs text-muted">Data, local e opções de resposta</span>
                          </span>
                          <ChevronRight size={16} className="text-muted" />
                        </button>
                      </>
                    ) : (
                      <div className={`rounded-2xl p-4 text-[13px] ${needsLinks ? "bg-wine-soft text-wine" : "bg-linen/60 text-ink/80"}`}>
                        {needsLinks && <p className="font-semibold">O QR code precisa da sua conta</p>}
                        <p className={`leading-relaxed ${needsLinks ? "mt-1" : ""}`}>
                          {account.userId
                            ? "Na sua conta, cada convidado recebe o seu link por WhatsApp e vê quem vem."
                            : "Entre na sua conta para enviar a cada convidado o seu link por WhatsApp e ver quem vem. O convite fica lá guardado."}
                        </p>
                        {account.userId && !localOnly && account.status.kind !== "error" ? (
                          <p className="mt-3 flex items-center gap-1.5 text-muted">
                            <LoaderCircle size={14} className="animate-spin" /> A guardar na conta…
                          </p>
                        ) : account.userId ? (
                          <button onClick={saveToAccount} className={`${ui.primary} mt-3 w-full`}>
                            <UploadCloud size={16} /> Guardar na conta
                          </button>
                        ) : (
                          <a href="/entrar" className={`${needsLinks ? ui.primary : ui.secondary} mt-3 w-full`}>
                            Entrar
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-hairline px-6 py-4">
              {step === "design" ? (
                <button onClick={startOver} className="text-[13px] text-muted underline-offset-2 hover:text-danger hover:underline">
                  Começar de novo
                </button>
              ) : (
                <button onClick={() => openStep(STEPS[stepIndex - 1].id)} className={`${ui.ghost} px-2`}>
                  <ChevronLeft size={16} /> Voltar
                </button>
              )}
              {nextStep && (
                <button onClick={() => openStep(nextStep)} className={ui.primary}>
                  Continuar <ChevronRight size={16} />
                </button>
              )}
            </div>
          </aside>
        )}

        {/* Centre: the invitation on the desk */}
        <main
          ref={wrapRef}
          className={`relative flex min-w-0 flex-1 items-center justify-center overflow-auto ${design ? "p-8 pt-20" : "p-6"} ${
            dragOver && design ? "bg-wine-soft" : ""
          }`}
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
          {design && step === "guests" && guestView === "list" && (
            <div className="absolute inset-0 z-20 bg-paper" data-guest-table>
              <GuestsTable
                title={eventName ?? ""}
                guests={guests}
                nameColumn={listNameColumn}
                usedColumns={mappedColumns}
                previewIndex={guests ? previewAt : null}
                onChange={changeGuests}
                onRenameColumn={renameColumn}
                onDeleteColumn={deleteColumn}
                onPreview={(i) => {
                  setPreviewIndex(i);
                  setGuestView("invite");
                }}
                onImport={() => setDialog("import")}
                floorPlan={floorPlan}
                onFloorPlanChange={setFloorPlan}
              />
            </div>
          )}
          {design && guests && (
            <div className="absolute left-1/2 top-5 z-10 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-hairline bg-paper/95 p-1 text-sm shadow-float backdrop-blur">
              <button
                className={`${ui.icon} h-8 w-8`}
                disabled={previewAt === 0}
                onClick={() => setPreviewIndex(previewAt - 1)}
                aria-label="Convidado anterior"
              >
                <ChevronLeft size={18} />
              </button>
              <select
                value={previewAt}
                onChange={(e) => setPreviewIndex(Number(e.target.value))}
                className="max-w-60 rounded-lg bg-transparent px-1 py-1 font-medium"
                aria-label="Convidado em pré-visualização"
              >
                {guests.rows.map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {guestName(r, i)}
                  </option>
                ))}
              </select>
              <button
                className={`${ui.icon} h-8 w-8`}
                disabled={previewAt >= guestCount - 1}
                onClick={() => setPreviewIndex(previewAt + 1)}
                aria-label="Convidado seguinte"
              >
                <ChevronRight size={18} />
              </button>
              {nameField && (
                <>
                  <span className="mx-1 h-5 w-px bg-hairline" />
                  {(["shortest", "longest"] as const).map((which) => (
                    <button
                      key={which}
                      className="whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium text-muted hover:bg-linen hover:text-ink"
                      title={which === "shortest" ? "Ver o convidado com o nome mais curto" : "Ver o convidado com o nome mais comprido"}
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
            <Welcome
              loading={!fontsReady || !restored}
              dragOver={dragOver}
              signedIn={!!account.userId}
              onUpload={() => fileRef.current?.click()}
              onSample={loadSample}
              onOpenEvents={() => setDialog("open")}
              fonts={fonts}
              fontsReady={fontsReady}
              onTemplate={openTemplate}
              templateCategory={eventTypeId ? eventType(eventTypeId).category : undefined}
              eventLabel={eventTypeId || localDetails ? eventName : null}
              templateEvent={templateEvent}
            />
          ) : (
            <div
              data-page
              className="relative shrink-0 bg-white shadow-paper"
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
                  const hiddenHere = !fieldShows(f, previewRow);
                  if (f.kind === "image") {
                    if (!f.image) return null;
                    return (
                      <image
                        key={f.id}
                        opacity={hiddenHere ? 0.18 : 1}
                        data-image={f.id}
                        href={f.image}
                        x={f.x}
                        y={f.y}
                        width={f.w}
                        height={f.h}
                        preserveAspectRatio="xMidYMid meet"
                      />
                    );
                  }
                  if (f.kind === "qr") {
                    const q = layoutQr(fieldValue(f, viewRow) || placeholderLink(origin()), f);
                    return (
                      <g key={f.id} data-qr={f.id} opacity={hiddenHere ? 0.18 : 1}>
                        {f.qrBackground && <rect x={q.x} y={q.y} width={q.size} height={q.size} fill="#ffffff" />}
                        <path d={q.path} transform={`translate(${q.x} ${q.y}) scale(${q.module})`} fill={f.color} />
                      </g>
                    );
                  }
                  const L = layouts[f.id];
                  if (!L) return null;
                  return (
                    <g key={f.id} fill={f.color} opacity={hiddenHere ? 0.18 : 1} data-hidden-here={hiddenHere || undefined}>
                      {L.icon && fieldIcon(f) && (
                        <path
                          data-icon={fieldIcon(f)!}
                          d={ICON_PATHS[fieldIcon(f)!]}
                          transform={`translate(${L.icon.x} ${L.icon.y}) scale(${L.icon.size / ICON_GRID})`}
                          fill={ICON_FILLED.has(fieldIcon(f)!) ? f.color : "none"}
                          stroke={ICON_FILLED.has(fieldIcon(f)!) ? "none" : f.color}
                          strokeWidth={ICON_STROKE}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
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
              <div className="absolute inset-0" onPointerDown={onPageDown} onDoubleClick={onPageDoubleClick}>
                {showBoxes &&
                  guides?.v.map((x) => (
                    <div key={`v${x}`} data-guide className="pointer-events-none absolute inset-y-0 w-px bg-wine" style={{ left: x * k }} />
                  ))}
                {showBoxes &&
                  guides?.h.map((y) => (
                    <div key={`h${y}`} data-guide className="pointer-events-none absolute inset-x-0 h-px bg-wine" style={{ top: y * k }} />
                  ))}
                {showBoxes &&
                  fields.map((f) => {
                    const isSel = f.id === selectedId;
                    const over = f.kind === "qr" ? Math.min(f.w, f.h) < MIN_QR_PT : f.kind === "text" && layouts[f.id]?.overflow;
                    return (
                      <div
                        key={f.id}
                        data-field={f.id}
                        data-shows={layouts[f.id]?.lines.map((l) => l.text).join(" ")}
                        onPointerDown={(e) => startDrag(e, f, "move")}
                        onPointerMove={onDragMove}
                        onPointerUp={endDrag}
                        className={`group absolute cursor-move touch-none rounded-[3px] transition-colors ${
                          over
                            ? "outline outline-2 outline-danger"
                            : isSel
                              ? "outline outline-2 outline-wine"
                              : step === "generate"
                                ? "hover:outline-dashed hover:outline-1 hover:outline-wine/60" // finished look; outline on hover only
                                : "outline-dashed outline-1 outline-ink/25 hover:outline-wine/60"
                        }`}
                        style={{ left: f.x * k, top: f.y * k, width: f.w * k, height: f.h * k }}
                      >
                        {isSel && (
                          <>
                            <span className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded-md bg-wine px-1.5 py-0.5 text-[11px] font-medium text-white">
                              {f.label}
                            </span>
                            <div
                              onPointerDown={(e) => startDrag(e, f, "resize")}
                              onPointerMove={onDragMove}
                              onPointerUp={endDrag}
                              aria-label="Redimensionar"
                              className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-wine bg-white"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {output && compare !== "off" && (
            <div className="absolute bottom-5 left-1/2 flex w-max max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-[13px] text-paper shadow-float">
              <span className="max-w-md leading-snug">
                {stale
                  ? "Mudou alguma coisa depois de verificar. Verifique de novo."
                  : compare === "difference"
                    ? "Onde o PDF e o ecrã coincidem fica preto. Um contorno fino é normal; um texto duplicado ou fora do sítio indica erro."
                    : "O PDF por cima do ecrã, a 50%."}
              </span>
              <div className="flex shrink-0 rounded-lg bg-white/10 p-0.5" role="group" aria-label="Modo de comparação">
                {(["difference", "overlay"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setCompare(m)}
                    aria-pressed={compare === m}
                    className={`rounded-md px-2 py-1 text-xs font-medium ${compare === m ? "bg-paper text-ink" : "text-paper/80 hover:text-paper"}`}
                  >
                    {m === "difference" ? "Diferença" : "Sobrepor"}
                  </button>
                ))}
              </div>
              <a
                href={output.url}
                download={`convite-${design?.name.replace(/\.[^.]+$/, "") ?? "teste"}.pdf`}
                className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium text-paper/80 hover:text-paper"
              >
                Descarregar PDF
              </a>
              <button onClick={() => setCompare("off")} className="shrink-0 rounded-lg bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:bg-white">
                Voltar a editar
              </button>
            </div>
          )}
        </main>

        {/* Right: settings of the selected field (only when one is selected) */}
        {selected && !(step === "guests" && guestView === "list") && (
          <aside key={selected.id} className="pi-slide-in flex w-[320px] shrink-0 flex-col border-l border-hairline bg-paper">
            <div className="flex items-center gap-3 border-b border-hairline px-5 py-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-wine-soft text-wine">
                <FieldIcon kind={selected.kind} icon={fieldIcon(selected)} />
              </span>
              <input
                aria-label="Nome do campo"
                value={selected.label}
                onChange={(e) => updateField(selected.id, { label: e.target.value })}
                className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-1 font-display text-[22px] font-semibold leading-none hover:bg-linen/60 focus:bg-white focus:outline-none"
              />
              <button onClick={() => setSelectedId(null)} className={ui.icon} aria-label="Fechar definições">
                <X size={18} />
              </button>
            </div>
            <div className="relative min-h-0 flex-1 overflow-y-auto">
              <FieldPanel
                field={selected}
                layout={layouts[selected.id]}
                columns={guests?.columns ?? null}
                rows={guests?.rows ?? null}
                sample={selectedSample}
                onChange={(patch) => updateField(selected.id, patch)}
                onDelete={() => removeField(selected.id)}
                eventMap={eventMap}
              />
            </div>
          </aside>
        )}
      </div>

      {!mobileOk && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-paper p-8 text-center md:hidden">
          <Wordmark />
          <p className="mt-6 max-w-xs text-[15px] leading-relaxed text-muted">
            O editor de convites funciona melhor num computador, onde há espaço para o convite e para a lista de convidados.
          </p>
          <button onClick={() => setMobileOk(true)} className={`${ui.secondary} mt-6`}>
            Continuar mesmo assim
          </button>
        </div>
      )}

      {dialog === "import" && (
        <ImportDialog
          existing={guests}
          nameColumn={guests ? listNameColumn : null}
          initial={importInitial}
          onImport={importDone}
          onTemplate={() => downloadBytes(guestTemplateWorkbook(), "modelo-convidados.xlsx", XLSX_MIME)}
          onClose={() => {
            setDialog(null);
            setImportInitial(null);
          }}
        />
      )}
      {dialog === "rename" && (
        <Modal
          title="Mudar o nome"
          description="Só para si: ajuda a distinguir os seus convites."
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className={ui.ghost} onClick={() => setDialog(null)}>
                Cancelar
              </button>
              <button
                className={ui.primary}
                disabled={!renameValue.trim()}
                onClick={() => {
                  setProjectName(renameValue);
                  setDialog(null);
                }}
              >
                Guardar
              </button>
            </>
          }
        >
          <label className={ui.label}>
            Nome do convite
            <input
              autoFocus
              value={renameValue}
              maxLength={120}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && renameValue.trim()) {
                  setProjectName(renameValue);
                  setDialog(null);
                }
              }}
              placeholder="Ex.: Casamento Ana & João"
              className={`${ui.input} mt-1.5 py-2.5 text-[15px]`}
            />
          </label>
        </Modal>
      )}
      {dialog === "delete-project" && (
        <Modal
          title={`Apagar «${eventName ?? "este convite"}»?`}
          description="O design, os textos e a lista de convidados deste convite saem deste navegador."
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className={ui.ghost} onClick={() => setDialog(null)}>
                Cancelar
              </button>
              <button className={`${ui.primary} bg-danger hover:bg-danger/90`} onClick={() => void deleteCurrentProject()}>
                Apagar convite
              </button>
            </>
          }
        >
          {account.userId && eventId ? (
            <label className="flex gap-3 rounded-2xl border border-hairline p-4 text-sm">
              <input type="checkbox" className="mt-0.5" checked={alsoDeleteEvent} onChange={(e) => setAlsoDeleteEvent(e.target.checked)} />
              <span>
                <span className="block font-medium">Apagar também da conta</span>
                <span className="mt-0.5 block text-muted">
                  Inclui as respostas dos convidados, e os links deixam de funcionar. Se não marcar, pode voltar a abrir o evento em «Os meus
                  eventos».
                </span>
              </span>
            </label>
          ) : (
            <p className="text-sm text-muted">Esta ação não pode ser desfeita.</p>
          )}
        </Modal>
      )}
      {dialog === "event" && eventId && (
        <EventDetailsDialog eventId={eventId} onClose={() => setDialog(null)} onSaved={onEventSaved} />
      )}
      {dialog === "templates" && (
        <Modal
          title="Modelos"
          description="Troca o design do convite. Os elementos que já pôs ficam onde estão."
          onClose={() => setDialog(null)}
          wide
        >
          <TemplateGallery
            fonts={fonts}
            fontsReady={fontsReady}
            onPick={openTemplate}
            compact
            initialCategory={eventTypeId ? eventType(eventTypeId).category : undefined}
            event={templateEvent}
          />
        </Modal>
      )}
      {dialog === "open" && <OpenEventDialog currentEventId={eventId} onClose={() => setDialog(null)} onOpen={(id) => void openFromAccount(id)} />}
      {dialog === "generate" && design && guests && (
        <GenerateDialog
          design={design}
          fields={fields}
          fonts={fonts}
          guests={outputGuests ?? guests}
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

interface AddOptionProps {
  name: string;
  hint: string;
  icon: ReactNode;
  onPick: () => void;
  /** Why it can't be added yet; null/undefined = available. */
  off?: string | null;
}

/** One line of Elementos → Adicionar. */
function AddOption({ name, hint, icon, onPick, off }: AddOptionProps) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={!!off}
      aria-label={name}
      data-add-element={name}
      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-linen/70 disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${off ? "bg-linen/60 text-muted/60" : "bg-wine-soft text-wine"}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-medium ${off ? "text-muted" : "text-ink"}`}>{name}</span>
        <span className={`block text-[12px] leading-snug ${off ? "text-muted/80" : "text-muted"}`}>{off ?? hint}</span>
      </span>
    </button>
  );
}

function FieldIcon({ kind, icon }: { kind: Field["kind"]; icon?: IconName | null }) {
  if (icon) return <IconGlyph name={icon} size={18} />;
  if (kind === "qr") return <QrCode size={18} />;
  if (kind === "image") return <ImageIcon size={18} />;
  return <Type size={18} />;
}
