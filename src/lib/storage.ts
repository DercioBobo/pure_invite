// Autosave in the browser (IndexedDB). No account needed; nothing leaves the device.
//
// Each invitation is a "project" with its own slot: project:<id> (fields, guests…) and
// design:<id> (the design file, stored apart so a large PDF is written only when it
// changes). The index lists the projects and which one is open.
import type { EventDetails } from "./sync";
import { createStore, del, delMany, get, getMany, set, type UseStore } from "idb-keyval";
import type { GuestList, RawTable } from "./guests";
import type { FloorPlan } from "./floorplan";
import type { Design, Field } from "./types";

/** Bump when the saved project shape changes incompatibly; older saves are then ignored. */
const VERSION = 1;

/** How many invitations one person can work on at a time. */
export const MAX_PROJECTS = 2;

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
  /** The host chose «Desligar da conta»: stays only in this browser, not saved to the account by itself. */
  localOnly?: boolean;
  /** Details from «Novo evento» (type, date, place…), kept here until the event is in an account. */
  details?: Partial<EventDetails> | null;
  /** The room plan (tables, dance floor…), if one was started. */
  floorPlan?: FloorPlan | null;
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

interface ProjectsIndex {
  version: 1;
  activeId: string;
  projects: ProjectMeta[];
}

export class ProjectLimitError extends Error {
  constructor() {
    super(`Pode ter até ${MAX_PROJECTS} convites. Apague um para criar outro.`);
  }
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
  globalThis.navigator?.storage?.persist?.().catch(() => {});
}

const projectKey = (id: string) => `project:${id}`;
const designKey = (id: string) => `design:${id}`;
const newId = () => crypto.randomUUID();

const isProject = (p: unknown): p is SavedProject =>
  typeof p === "object" && p !== null && (p as SavedProject).version === VERSION && Array.isArray((p as SavedProject).fields);

const isDesign = (d: unknown): d is Design =>
  typeof d === "object" && d !== null && (d as Design).bytes instanceof Uint8Array && (d as Design).widthPt > 0;

const isIndex = (x: unknown): x is ProjectsIndex =>
  typeof x === "object" && x !== null && (x as ProjectsIndex).version === 1 && Array.isArray((x as ProjectsIndex).projects);

/** "Convite 2" for the second invitation, and so on (skipping a name already in use). */
function defaultName(existing: ProjectMeta[]): string {
  for (let n = existing.length + 1; ; n++) if (!existing.some((p) => p.name === `Convite ${n}`)) return `Convite ${n}`;
}

async function writeIndex(index: ProjectsIndex) {
  await set("projects", index, db());
}

/** Reads the index, creating it on first use (and moving a save from before projects existed into project 1). */
async function readIndex(): Promise<ProjectsIndex> {
  const existing = await get("projects", db());
  if (isIndex(existing) && existing.projects.length > 0) return existing;

  const now = Date.now();
  const id = newId();
  const [legacyProject, legacyDesign] = await getMany(["project", "design"], db());
  let name = "Convite 1";
  if (isProject(legacyProject)) {
    await set(projectKey(id), legacyProject, db());
    name = legacyProject.eventName || name;
  }
  if (isDesign(legacyDesign)) {
    await set(designKey(id), legacyDesign, db());
    if (!isProject(legacyProject) || !legacyProject.eventName) name = legacyDesign.name.replace(/\.[^.]+$/, "") || name;
  }
  await delMany(["project", "design"], db());
  const index: ProjectsIndex = { version: 1, activeId: id, projects: [{ id, name, createdAt: now, updatedAt: now }] };
  await writeIndex(index);
  return index;
}

export async function loadProjectData(id: string): Promise<{ project: SavedProject | null; design: Design | null }> {
  const [project, design] = await getMany([projectKey(id), designKey(id)], db());
  return { project: isProject(project) ? project : null, design: isDesign(design) ? design : null };
}

/** The list of projects and the open one, with its saved work. */
export async function loadWorkspace(): Promise<{
  projects: ProjectMeta[];
  activeId: string;
  project: SavedProject | null;
  design: Design | null;
}> {
  const index = await readIndex();
  const active = index.projects.some((p) => p.id === index.activeId) ? index.activeId : index.projects[0].id;
  return { projects: index.projects, activeId: active, ...(await loadProjectData(active)) };
}

/** Front page: the open project's name and whether it has any work yet. */
export async function peekActive(): Promise<{ name: string; hasWork: boolean; count: number; eventId?: string | null; localOnly?: boolean } | null> {
  const existing = await get("projects", db());
  if (!isIndex(existing)) {
    const [p, d] = await getMany(["project", "design"], db());
    if (!isProject(p) && !isDesign(d)) return null;
    return { name: (isProject(p) && p.eventName) || (isDesign(d) ? d.name.replace(/\.[^.]+$/, "") : "o seu convite"), hasWork: true, count: 1 };
  }
  const meta = existing.projects.find((p) => p.id === existing.activeId) ?? existing.projects[0];
  if (!meta) return null;
  const { project, design } = await loadProjectData(meta.id);
  return {
    name: meta.name,
    hasWork: !!design || !!project?.fields.length,
    count: existing.projects.length,
    eventId: project?.eventId ?? null,
    localOnly: !!project?.localOnly,
  };
}

export async function saveProject(id: string, p: Omit<SavedProject, "version" | "savedAt">): Promise<number> {
  askPersist();
  const savedAt = Date.now();
  await set(projectKey(id), { ...p, version: VERSION, savedAt }, db());
  const index = await readIndex();
  await writeIndex({ ...index, projects: index.projects.map((m) => (m.id === id ? { ...m, updatedAt: savedAt } : m)) });
  return savedAt;
}

export async function saveDesign(id: string, design: Design | null): Promise<void> {
  askPersist();
  if (design) await set(designKey(id), design, db());
  else await del(designKey(id), db());
}

/** A new, empty invitation, which becomes the open one. Fails beyond MAX_PROJECTS. */
export async function createProject(name?: string): Promise<{ projects: ProjectMeta[]; activeId: string }> {
  const index = await readIndex();
  if (index.projects.length >= MAX_PROJECTS) throw new ProjectLimitError();
  const now = Date.now();
  const meta: ProjectMeta = { id: newId(), name: name?.trim() || defaultName(index.projects), createdAt: now, updatedAt: now };
  const next = { ...index, activeId: meta.id, projects: [...index.projects, meta] };
  await writeIndex(next);
  return { projects: next.projects, activeId: meta.id };
}

export async function setActiveProject(id: string): Promise<void> {
  const index = await readIndex();
  if (index.projects.some((p) => p.id === id)) await writeIndex({ ...index, activeId: id });
}

export async function renameProject(id: string, name: string): Promise<ProjectMeta[]> {
  const clean = name.trim().slice(0, 120);
  const index = await readIndex();
  if (!clean) return index.projects;
  const projects = index.projects.map((p) => (p.id === id ? { ...p, name: clean } : p));
  await writeIndex({ ...index, projects });
  return projects;
}

/** Deletes a project from this browser. If it was the last one, an empty "Convite 1" takes its place. */
export async function deleteProject(id: string): Promise<{ projects: ProjectMeta[]; activeId: string }> {
  const index = await readIndex();
  await delMany([projectKey(id), designKey(id)], db());
  let projects = index.projects.filter((p) => p.id !== id);
  if (projects.length === 0) {
    const now = Date.now();
    projects = [{ id: newId(), name: "Convite 1", createdAt: now, updatedAt: now }];
  }
  const activeId = projects.some((p) => p.id === index.activeId) ? index.activeId : projects[0].id;
  await writeIndex({ ...index, activeId, projects });
  return { projects, activeId };
}

/** Empties a project (design, texts, guests) but keeps it. */
export async function clearProject(id: string): Promise<void> {
  await delMany([projectKey(id), designKey(id)], db());
}

/**
 * After an event is deleted from the account: invitations in this browser that were linked to
 * it stay here, only in this browser (and are not saved to the account again by themselves).
 */
export async function forgetEvent(eventId: string): Promise<void> {
  const index = await readIndex();
  for (const meta of index.projects) {
    const { project } = await loadProjectData(meta.id);
    if (project?.eventId === eventId) await set(projectKey(meta.id), { ...project, eventId: null, localOnly: true }, db());
  }
}
