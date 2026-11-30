"use client";

import { Check, CloudCheck, CloudOff, FolderOpen, Gift, LayoutTemplate, ListChecks, LoaderCircle, LogOut, Redo2, Settings2, Undo2, Unlink, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { isAdmin } from "@/lib/remoteTemplates";
import { Menu, MenuItem, ui } from "./ui";
import type { SyncStatus } from "./useAccountSync";

export type Step = "design" | "guests" | "generate";

export const STEPS: { id: Step; label: string }[] = [
  { id: "design", label: "Convite" },
  { id: "guests", label: "Convidados" },
  { id: "generate", label: "Enviar" },
];

const time = (at: number) => new Date(at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });

export function Wordmark() {
  return (
    <Link href="/" className="font-display text-[24px] font-semibold leading-none tracking-tight text-ink" title="Página inicial">
      Pure Invite
    </Link>
  );
}

/** The four steps of making invitations. Done steps show a tick; any step can be opened. */
function Stepper({ step, done, onStep }: { step: Step; done: Record<Step, boolean>; onStep: (s: Step) => void }) {
  return (
    <nav aria-label="Passos" className="flex items-center gap-1">
      {STEPS.map((s, i) => {
        const active = s.id === step;
        return (
          <div key={s.id} className="flex items-center gap-1">
            {i > 0 && <span className="h-px w-5 bg-hairline" aria-hidden />}
            <button
              type="button"
              onClick={() => onStep(s.id)}
              aria-label={s.label}
              aria-current={active ? "step" : undefined}
              className={`flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3 text-sm transition-colors ${
                active ? "bg-wine-soft font-semibold text-wine" : "text-muted hover:bg-linen/70 hover:text-ink"
              }`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                  active ? "bg-wine text-white" : done[s.id] ? "bg-ink/80 text-white" : "border border-hairline bg-paper text-muted"
                }`}
              >
                {done[s.id] && !active ? <Check size={13} strokeWidth={3} /> : i + 1}
              </span>
              {s.label}
            </button>
          </div>
        );
      })}
    </nav>
  );
}

export default function TopBar({
  projectSwitcher,
  hasDesign,
  step,
  done,
  onStep,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  localSavedAt,
  localError,
  userId,
  email,
  eventId,
  eventName,
  sync,
  onSaveToAccount,
  onRetrySync,
  onOpenEvents,
  onEventDetails,
  onUnlink,
  localOnly,
  onSignOut,
}: {
  /** The open invitation's name and menu (switch, new, rename, delete). */
  projectSwitcher?: React.ReactNode;
  hasDesign: boolean;
  step: Step;
  done: Record<Step, boolean>;
  onStep: (s: Step) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  localSavedAt: number | null;
  localError: boolean;
  userId: string | null | undefined;
  email: string | null;
  eventId: string | null;
  eventName: string | null;
  sync: SyncStatus;
  onSaveToAccount: () => void;
  onRetrySync: () => void;
  onOpenEvents: () => void;
  onEventDetails: () => void;
  onUnlink: () => void;
  /** Unlinked on purpose («Desligar da conta»): not saved to the account by itself. */
  localOnly: boolean;
  onSignOut: () => void;
}) {
  const linked = !!userId && !!eventId;
  const router = useRouter();
  // The admin area is only offered to accounts in public.admins.
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let live = true;
    if (userId) isAdmin().then((a) => live && setAdmin(a));
    return () => {
      live = false;
    };
  }, [userId]);

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center gap-6 border-b border-hairline bg-paper px-5">
      <div className="flex items-center gap-2">
        <Wordmark />
        {projectSwitcher && (
          <>
            <span className="mx-1 h-6 w-px bg-hairline" aria-hidden />
            {projectSwitcher}
          </>
        )}
      </div>
      {hasDesign && <Stepper step={step} done={done} onStep={onStep} />}

      <div className="ml-auto flex items-center gap-2">
        {hasDesign && (
          <div className="mr-1 flex items-center">
            <button onClick={onUndo} disabled={!canUndo} className={ui.icon} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
              <Undo2 size={18} />
            </button>
            <button onClick={onRedo} disabled={!canRedo} className={ui.icon} title="Refazer (Ctrl+Shift+Z)" aria-label="Refazer">
              <Redo2 size={18} />
            </button>
          </div>
        )}

        {/* Where the work is saved. */}
        {linked ? (
          <span className="flex items-center gap-1.5 text-[13px]" data-sync-status={sync.kind}>
            {sync.kind === "syncing" && (
              <>
                <LoaderCircle size={16} className="animate-spin text-muted" /> <span className="text-muted">A guardar…</span>
              </>
            )}
            {(sync.kind === "synced" || sync.kind === "idle") && (
              <span className="flex items-center gap-1.5 text-muted" title={sync.kind === "synced" ? `Guardado na conta às ${time(sync.at)}` : undefined}>
                <CloudCheck size={16} className="text-emerald-700" /> Guardado na conta
              </span>
            )}
            {sync.kind === "error" && (
              <button onClick={onRetrySync} title={sync.message} className="flex items-center gap-1.5 font-medium text-danger hover:underline">
                <CloudOff size={16} /> Não guardado. Tentar de novo
              </button>
            )}
          </span>
        ) : userId && hasDesign && localOnly && sync.kind !== "syncing" ? (
          // Unlinked on purpose: saving to the account again is the host's choice.
          <button onClick={onSaveToAccount} className={ui.secondary} title="Este convite está só neste navegador">
            <UploadCloud size={16} /> Guardar na conta
          </button>
        ) : userId && hasDesign && sync.kind === "error" ? (
          <button onClick={onSaveToAccount} title={sync.message} className="flex items-center gap-1.5 text-[13px] font-medium text-danger hover:underline" data-sync-status="error">
            <CloudOff size={16} /> Não guardado. Tentar de novo
          </button>
        ) : userId && hasDesign ? (
          // The first, automatic save to the account is on its way.
          <span className="flex items-center gap-1.5 text-[13px] text-muted" data-sync-status="syncing">
            <LoaderCircle size={16} className="animate-spin" /> A guardar…
          </span>
        ) : localError ? (
          <span className="text-[13px] font-medium text-danger" title="O navegador recusou guardar (espaço cheio ou janela privada?)">
            Não foi possível guardar
          </span>
        ) : localSavedAt ? (
          <span className="text-[13px] text-muted" title="Guardado automaticamente neste navegador">
            Guardado às {time(localSavedAt)}
          </span>
        ) : null}

        {userId === undefined ? (
          <span className="h-9 w-9" />
        ) : !userId ? (
          <Link href="/entrar" className={ui.ghost} title="Entre para guardar os eventos na sua conta e receber respostas dos convidados">
            Entrar
          </Link>
        ) : (
          <Menu
            label="Conta"
            triggerProps={{ "data-account": email ?? "", className: "rounded-full" }}
            trigger={
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-wine text-sm font-semibold uppercase text-white">
                {(email ?? "?").slice(0, 1)}
              </span>
            }
          >
            {(close) => (
              <>
                <div className="border-b border-hairline px-3 pb-2.5 pt-1.5">
                  <p className="text-xs text-muted">Entrou como</p>
                  <p className="truncate text-sm font-medium">{email}</p>
                </div>
                <div className="pt-1.5">
                  {linked && (
                    <>
                      <p className="truncate px-3 pb-1 pt-0.5 text-xs text-muted">Evento: {eventName}</p>
                      <MenuItem icon={<ListChecks size={16} />} onClick={() => (close(), router.push(`/evento/${eventId}`))}>
                        Respostas dos convidados
                      </MenuItem>
                      <MenuItem icon={<Gift size={16} />} onClick={() => (close(), router.push(`/evento/${eventId}/presentes`))}>
                        Lista de presentes
                      </MenuItem>
                      <MenuItem icon={<Settings2 size={16} />} onClick={() => (close(), onEventDetails())}>
                        Detalhes do evento
                      </MenuItem>
                    </>
                  )}
                  <MenuItem icon={<FolderOpen size={16} />} onClick={() => (close(), onOpenEvents())}>
                    Os meus eventos
                  </MenuItem>
                  {admin && (
                    <MenuItem icon={<LayoutTemplate size={16} />} onClick={() => (close(), router.push("/admin/modelos"))}>
                      Administração: modelos
                    </MenuItem>
                  )}
                  {linked && (
                    <MenuItem icon={<Unlink size={16} />} onClick={() => (close(), onUnlink())}>
                      Desligar da conta
                    </MenuItem>
                  )}
                  <MenuItem icon={<LogOut size={16} />} onClick={() => (close(), onSignOut())}>
                    Sair
                  </MenuItem>
                </div>
              </>
            )}
          </Menu>
        )}
      </div>
    </header>
  );
}
