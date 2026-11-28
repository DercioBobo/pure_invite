// Autosave in the browser (IndexedDB). No account needed; nothing leaves the device.
import { createStore, delMany, getMany, set, type UseStore } from "idb-keyval";
import type { GuestList, RawTable } from "./guests";
import type { Design, Field } from "./types";

/** Bump when the saved shape changes incompatibly; older saves are then ignored. */
const VERSION = 1;

export interface GuestImport {
  raw: RawTable;
  hasHeader: boolean;
  source: string;
}

export interface SavedProject {
  version: number;
  savedAt: number;
  fields: Field[];
  guests: GuestList | null;
  guestImport: GuestImport | null;
  previewIndex: number;
  /** Event in the host's account this work is linked to (null = only in this browser). */
  eventId?: string | null;
  eventName?: string | null;
}

let store: UseStore | null = null;
function db(): UseStore {
  store ??= createStore("pure-invite", "autosave");
  return store;
}

let persistAsked = false;
/** Asks the browser not to evict our data under storage pressure (best effort). */
function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  navigator.storage?.persist?.().catch(() => {});
}

const isProject = (p: unknown): p is SavedProject =>
  typeof p === "object" && p !== null && (p as SavedProject).version === VERSION && Array.isArray((p as SavedProject).fields);

const isDesign = (d: unknown): d is Design =>
  typeof d === "object" && d !== null && (d as Design).bytes instanceof Uint8Array && (d as Design).widthPt > 0;

export async function loadSaved(): Promise<{ project: SavedProject | null; design: Design | null }> {
  const [project, design] = await getMany(["project", "design"], db());
  return { project: isProject(project) ? project : null, design: isDesign(design) ? design : null };
}

export async function saveProject(p: Omit<SavedProject, "version" | "savedAt">): Promise<number> {
  askPersist();
  const savedAt = Date.now();
  await set("project", { ...p, version: VERSION, savedAt }, db());
  return savedAt;
}

/** The design is stored on its own so a large PDF is written only when it changes. */
export async function saveDesign(design: Design | null): Promise<void> {
  askPersist();
  if (design) await set("design", design, db());
  else await delMany(["design"], db());
}

export async function clearSaved(): Promise<void> {
  await delMany(["project", "design"], db());
}
