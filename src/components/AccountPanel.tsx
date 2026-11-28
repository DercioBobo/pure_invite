"use client";

import Link from "next/link";
import type { SyncStatus } from "./useAccountSync";

const time = (at: number) => new Date(at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });

/** Sidebar section: save the event to the account, its sync status, details, open another. */
export default function AccountPanel({
  userId,
  eventId,
  eventName,
  status,
  hasDesign,
  onSave,
  onOpen,
  onDetails,
  onRetry,
  onUnlink,
}: {
  userId: string | null | undefined;
  eventId: string | null;
  eventName: string | null;
  status: SyncStatus;
  hasDesign: boolean;
  onSave: () => void;
  onOpen: () => void;
  onDetails: () => void;
  onRetry: () => void;
  onUnlink: () => void;
}) {
  if (userId === undefined) return null;

  return (
    <section className="space-y-2" data-account-panel>
      <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Conta</h2>

      {!userId ? (
        <p className="text-sm text-stone-600">
          <Link href="/entrar" className="font-medium text-rose-700 underline">
            Entre
          </Link>{" "}
          para guardar o evento na sua conta, pôr um QR code em cada convite e receber as respostas.
          {eventId && <span className="mt-1 block text-xs text-amber-700">Este evento está ligado a uma conta: entre para continuar a sincronizar.</span>}
        </p>
      ) : !eventId ? (
        <>
          <button
            onClick={onSave}
            disabled={!hasDesign || status.kind === "syncing"}
            title={hasDesign ? undefined : "Carregue primeiro um design"}
            className="w-full rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-40"
          >
            {status.kind === "syncing" ? "A guardar…" : "Guardar na conta"}
          </button>
          <button onClick={onOpen} className="w-full rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100">
            Abrir evento da conta
          </button>
          {status.kind === "error" && <p className="text-xs text-red-700">{status.message}</p>}
        </>
      ) : (
        <div className="space-y-2 rounded-lg bg-stone-50 p-3 text-sm">
          <p className="truncate font-medium" title={eventName ?? undefined}>
            {eventName ?? "Evento"}
          </p>
          <p className="text-xs" data-sync-status={status.kind}>
            {status.kind === "syncing" && <span className="text-stone-500">A sincronizar…</span>}
            {status.kind === "synced" && <span className="text-emerald-700">Guardado na conta às {time(status.at)}</span>}
            {status.kind === "idle" && <span className="text-stone-500">Ligado à conta</span>}
            {status.kind === "error" && (
              <span className="text-red-700">
                {status.message}{" "}
                <button onClick={onRetry} className="underline">
                  tentar de novo
                </button>
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <button onClick={onDetails} className="font-medium text-rose-700 underline">
              Detalhes do evento
            </button>
            <button onClick={onOpen} className="text-stone-600 underline">
              Abrir outro
            </button>
            <button onClick={onUnlink} className="text-stone-400 underline" title="Continua a editar só neste navegador">
              Desligar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
