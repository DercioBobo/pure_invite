"use client";

import { Check, LoaderCircle, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { forgetEvent } from "@/lib/storage";
import { deleteEvent, loadEventDetails, saveEventDetails, type EventDetails } from "@/lib/sync";
import { Shell, useAccount } from "./AppShell";
import { cleanDetails, EventDetailsFields, mapLinkOk } from "./EventDialogs";
import Modal from "./Modal";
import { ui } from "./ui";

/** An event's settings as a page: name, type, date, place, deadline, RSVP questions; deleting it. */
export default function EventSettings({ eventId }: { eventId: string }) {
  const router = useRouter();
  const account = useAccount();
  const [d, setD] = useState<EventDetails | null | undefined>(undefined);
  const [saved, setSaved] = useState<EventDetails | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!account) return;
    let live = true;
    loadEventDetails(eventId).then(
      (x) => {
        if (!live) return;
        setD(x);
        setSaved(x);
      },
      () => live && setD(null),
    );
    return () => {
      live = false;
    };
  }, [account, eventId]);

  const back = { href: `/evento/${eventId}`, label: "Evento" };

  if (account !== null && d === undefined) {
    return (
      <Shell title="Definições" back={back}>
        <p className="flex items-center justify-center gap-2 py-32 text-muted">
          <LoaderCircle size={18} className="animate-spin" /> A carregar…
        </p>
      </Shell>
    );
  }
  if (!d) {
    return (
      <Shell title="Definições">
        <div className="mx-auto mt-24 max-w-sm rounded-3xl bg-paper p-8 text-center shadow-paper">
          <h1 className="font-display text-[28px] font-semibold">{account ? "Evento não encontrado" : "Entre para ver o evento"}</h1>
          <Link href={account ? "/eventos" : "/entrar"} className={`${ui.primary} mt-6`}>
            {account ? "Os meus eventos" : "Entrar"}
          </Link>
        </div>
      </Shell>
    );
  }

  const changed = JSON.stringify(d) !== JSON.stringify(saved);

  async function save() {
    if (!d) return;
    setState("saving");
    setError(null);
    try {
      const clean = cleanDetails(d);
      await saveEventDetails(eventId, clean);
      setD(clean);
      setSaved(clean);
      setState("saved");
    } catch (e) {
      setError((e as Error).message);
      setState("idle");
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await deleteEvent(eventId);
      await forgetEvent(eventId).catch(() => {});
      router.push("/eventos");
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  return (
    <Shell title="Definições" back={back}>
      <main className="mx-auto w-full max-w-2xl px-6 py-10">
        <h1 className="font-display text-[36px] font-semibold leading-tight">Definições do evento</h1>
        <p className="mt-1 text-sm text-muted">Aparecem na página onde cada convidado responde. O elemento «Local» do convite usa este local.</p>

        <section className="mt-6 rounded-3xl bg-paper p-6 shadow-paper">
          <EventDetailsFields
            d={d}
            onChange={(x) => {
              setD(x);
              setState("idle");
            }}
          />
          <div className="mt-6 flex items-center justify-end gap-3">
            {state === "saved" && !changed && (
              <span className="flex items-center gap-1.5 text-sm text-emerald-700" role="status">
                <Check size={16} /> Guardado
              </span>
            )}
            {error && <span className="text-sm text-danger">{error}</span>}
            <button onClick={() => void save()} disabled={!changed || state === "saving" || !mapLinkOk(d.map_url)} className={ui.primary}>
              {state === "saving" ? "A guardar…" : "Guardar"}
            </button>
          </div>
        </section>

        <section className="mt-8 rounded-3xl border border-danger/20 p-6">
          <h2 className="font-semibold text-ink">Apagar o evento</h2>
          <p className="mt-1 text-sm text-muted">
            Apaga o convite, os convidados e as respostas da conta. Os links dos convidados deixam de funcionar.
          </p>
          <button onClick={() => setConfirmDelete(true)} className={`${ui.ghost} mt-4 text-danger hover:bg-danger/5 hover:text-danger`}>
            <Trash2 size={16} /> Apagar evento
          </button>
        </section>
      </main>

      {confirmDelete && (
        <Modal
          title={`Apagar «${d.name}»?`}
          description="As respostas dos convidados também são apagadas, e os links dos convites deixam de funcionar."
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <button className={ui.ghost} onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
              <button className={`${ui.primary} bg-danger hover:bg-danger/90`} disabled={deleting} onClick={() => void remove()}>
                {deleting ? "A apagar…" : "Apagar evento"}
              </button>
            </>
          }
        >
          <p className="text-sm text-muted">Esta ação não pode ser desfeita.</p>
        </Modal>
      )}
    </Shell>
  );
}
