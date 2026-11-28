"use client";

import { Check, ChevronsUpDown, Pencil, Plus, Trash2 } from "lucide-react";
import { MAX_PROJECTS, type ProjectMeta } from "@/lib/storage";
import { Menu, MenuItem } from "./ui";

function updated(at: number): string {
  const mins = Math.round((Date.now() - at) / 60000);
  if (mins < 1) return "agora mesmo";
  if (mins < 60) return `há ${mins} min`;
  const d = new Date(at);
  if (d.toDateString() === new Date().toDateString()) return `hoje às ${d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}`;
  return d.toLocaleDateString("pt-PT", { day: "numeric", month: "short" });
}

/** The open invitation's name; its menu switches between invitations, creates, renames or deletes. */
export default function ProjectSwitcher({
  projects,
  activeId,
  onSwitch,
  onNew,
  onRename,
  onDelete,
}: {
  projects: ProjectMeta[];
  activeId: string | null;
  onSwitch: (id: string) => void;
  onNew: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const active = projects.find((p) => p.id === activeId);
  if (!active) return null;
  const full = projects.length >= MAX_PROJECTS;

  return (
    <Menu
      align="left"
      label="Os seus convites"
      triggerProps={{
        "data-project-switcher": active.name,
        className:
          "flex max-w-64 items-center gap-2 rounded-xl border border-transparent px-3 py-1.5 text-left transition-colors hover:border-hairline hover:bg-white",
      }}
      trigger={
        <>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-ink">{active.name}</span>
          </span>
          <ChevronsUpDown size={15} className="shrink-0 text-muted" />
        </>
      }
    >
      {(close) => (
        <div className="w-72">
          <p className="flex items-baseline justify-between px-3 pb-2 pt-1.5 text-xs text-muted">
            <span>Os seus convites</span>
            <span className="tabular-nums">
              {projects.length} de {MAX_PROJECTS}
            </span>
          </p>
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitemradio"
              aria-checked={p.id === activeId}
              onClick={() => {
                close();
                if (p.id !== activeId) onSwitch(p.id);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                p.id === activeId ? "bg-wine-soft" : "hover:bg-linen/70"
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{p.name}</span>
                <span className="block text-xs text-muted">Alterado {updated(p.updatedAt)}</span>
              </span>
              {p.id === activeId && <Check size={16} className="shrink-0 text-wine" />}
            </button>
          ))}
          <div className="my-1.5 border-t border-hairline" />
          {full ? (
            <p className="px-3 py-2 text-xs leading-relaxed text-muted">
              Pode ter até {MAX_PROJECTS} convites ao mesmo tempo. Para começar outro, apague um que já não precisa.
            </p>
          ) : (
            <MenuItem icon={<Plus size={16} />} onClick={() => (close(), onNew())}>
              Novo convite
            </MenuItem>
          )}
          <MenuItem icon={<Pencil size={16} />} onClick={() => (close(), onRename())}>
            Mudar o nome
          </MenuItem>
          <MenuItem icon={<Trash2 size={16} />} danger onClick={() => (close(), onDelete())}>
            Apagar este convite
          </MenuItem>
        </div>
      )}
    </Menu>
  );
}
