import "fake-indexeddb/auto";
import { clear, createStore, get, set } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_PROJECTS,
  ProjectLimitError,
  createProject,
  deleteProject,
  loadProjectData,
  loadWorkspace,
  peekActive,
  renameProject,
  saveDesign,
  saveProject,
  setActiveProject,
} from "./storage";
import type { Design } from "./types";

const raw = createStore("pure-invite", "autosave");
const design = (name: string): Design => ({ kind: "pdf", name, bytes: new Uint8Array([1, 2, 3]), pageIndex: 0, widthPt: 100, heightPt: 200 });
const data = { fields: [], guests: null, guestImport: null, previewIndex: 0 };

beforeEach(async () => {
  await clear(raw);
});

describe("projects in the browser", () => {
  it("start with one empty project", async () => {
    const w = await loadWorkspace();
    expect(w.projects.map((p) => p.name)).toEqual(["Convite 1"]);
    expect(w.activeId).toBe(w.projects[0].id);
    expect(w.project).toBeNull();
    expect(w.design).toBeNull();
  });

  it("move work saved before projects existed into project 1", async () => {
    await set("project", { ...data, version: 1, savedAt: 1, eventName: "Casamento Ana & João" }, raw);
    await set("design", design("convite.pdf"), raw);
    const w = await loadWorkspace();
    expect(w.projects).toHaveLength(1);
    expect(w.projects[0].name).toBe("Casamento Ana & João");
    expect(w.project?.eventName).toBe("Casamento Ana & João");
    expect(w.design?.name).toBe("convite.pdf");
    expect(await get("project", raw)).toBeUndefined(); // old keys are gone
  });

  it("keep each project's work apart and allow at most two", async () => {
    const first = (await loadWorkspace()).activeId;
    await saveProject(first, { ...data, previewIndex: 7 });
    await saveDesign(first, design("a.pdf"));

    const { projects, activeId: second } = await createProject();
    expect(projects.map((p) => p.name)).toEqual(["Convite 1", "Convite 2"]);
    expect((await loadWorkspace()).activeId).toBe(second);
    expect((await loadProjectData(second)).design).toBeNull();
    expect((await loadProjectData(first)).project?.previewIndex).toBe(7);

    expect(MAX_PROJECTS).toBe(2);
    await expect(createProject()).rejects.toBeInstanceOf(ProjectLimitError);

    await setActiveProject(first);
    expect((await loadWorkspace()).design?.name).toBe("a.pdf");
  });

  it("rename, and delete (the other project opens; the last one is replaced by an empty one)", async () => {
    const first = (await loadWorkspace()).activeId;
    const { activeId: second } = await createProject("Aniversário");
    expect((await renameProject(first, "  Casamento  ")).find((p) => p.id === first)?.name).toBe("Casamento");

    const afterDelete = await deleteProject(second);
    expect(afterDelete.projects.map((p) => p.name)).toEqual(["Casamento"]);
    expect(afterDelete.activeId).toBe(first);

    const empty = await deleteProject(first);
    expect(empty.projects.map((p) => p.name)).toEqual(["Convite 1"]);
    expect((await loadProjectData(empty.activeId)).project).toBeNull();
  });

  it("tell the front page what is open", async () => {
    expect(await peekActive()).toBeNull();
    const id = (await loadWorkspace()).activeId;
    expect(await peekActive()).toMatchObject({ name: "Convite 1", hasWork: false });
    await saveDesign(id, design("x.pdf"));
    expect(await peekActive()).toMatchObject({ name: "Convite 1", hasWork: true, count: 1 });
  });
});
