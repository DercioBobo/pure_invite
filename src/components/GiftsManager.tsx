"use client";

import { ArrowDown, ArrowUp, Gift, ListChecks, LoaderCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { draftOf, emptyDraft, giftKind, giftRow, hostTaken, type GiftDraft, type GiftKind, type HostGift } from "@/lib/gifts";
import { addGift, deleteGift, loadGifts, removePick, updateGift } from "@/lib/giftsDb";
import { createClient } from "@/lib/supabase/client";
import { Shell } from "./AppShell";
import Modal from "./Modal";
import { Segmented, ui } from "./ui";

/** Quick starts for an empty list. */
const IDEAS: { name: string; kind: GiftKind; count?: number }[] = [
  { name: "Contribuição para a lua de mel", kind: "open" },
  { name: "Jogo de pratos", kind: "many", count: 12 },
  { name: "Jogo de toalhas", kind: "one" },
  { name: "Micro-ondas", kind: "one" },
];

export default function GiftsManager({ eventId }: { eventId: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadGifts>> | undefined>(undefined);
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<HostGift | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await loadGifts(eventId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [eventId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: s } = await createClient().auth.getSession();
      if (cancelled) return;
      setSignedIn(!!s.session);
      if (!s.session) return setData(null);
      await reload();
    })();
    // Guests choose while the host looks: refresh on return to the tab.
    const onVisible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload]);

  async function act(fn: () => Promise<void>) {
    try {
      await fn();
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const back = (
    <Link href={`/evento/${eventId}/respostas`} className={ui.ghost}>
      <ListChecks size={16} /> Respostas
    </Link>
  );
  const toEvent = { href: `/evento/${eventId}`, label: "Evento" };

  if (data === undefined || signedIn === undefined) {
    return (
      <Shell title="Lista de presentes" back={toEvent}>
        <p className="flex items-center justify-center gap-2 py-32 text-muted">
          <LoaderCircle size={18} className="animate-spin" /> A carregar a lista…
        </p>
      </Shell>
    );
  }
  if (data === null) {
    return (
      <Shell title="Lista de presentes">
        <div className="mx-auto mt-24 max-w-sm rounded-3xl bg-paper p-8 text-center shadow-paper">
          <h1 className="font-display text-[28px] font-semibold">{signedIn ? "Evento não encontrado" : "Entre para ver a lista"}</h1>
          <p className={`${ui.hint} mt-2`}>{signedIn ? "Este evento não existe ou pertence a outra conta." : "A lista de presentes fica na conta de quem criou o evento."}</p>
          <Link href={signedIn ? "/eventos" : "/entrar"} className={`${ui.primary} mt-6`}>
            {signedIn ? "Os meus eventos" : "Entrar"}
          </Link>
        </div>
      </Shell>
    );
  }

  const { gifts } = data;
  const chosen = gifts.filter((g) => g.picks.length > 0).length;
  const nextOrder = (gifts.at(-1)?.sort_order ?? -1) + 1;
  const move = (i: number, d: -1 | 1) =>
    act(async () => {
      const a = gifts[i];
      const b = gifts[i + d];
      // Renumber both so equal orders (gifts added at once) still swap.
      await Promise.all([updateGift(a.id, { sort_order: i + d }), updateGift(b.id, { sort_order: i })]);
    });

  return (
    <Shell title="Lista de presentes" back={toEvent} actions={back}>
      <div className="mx-auto w-full max-w-3xl px-6 py-10">
        <h1 className="font-display text-[40px] font-semibold leading-tight">{data.eventName}</h1>
        <p className="mt-1 text-sm text-muted">
          {gifts.length === 0
            ? "Escreva os presentes que gostariam de receber. Cada convidado vê a lista na sua página e escolhe o que oferece."
            : `${gifts.length} ${gifts.length === 1 ? "presente" : "presentes"}, ${chosen} ${chosen === 1 ? "já escolhido" : "já escolhidos"}. Os convidados veem o que foi escolhido, mas não por quem.`}
        </p>

        <section className="mt-8 rounded-3xl bg-paper p-6 shadow-paper">
          <p className="font-display text-[22px] font-semibold">Juntar um presente</p>
          <GiftForm key={gifts.length} submit="Juntar à lista" onSave={(row) => act(() => addGift(eventId, row, nextOrder))} />
          {gifts.length === 0 && (
            <div className="mt-5 border-t border-hairline pt-4">
              <p className={ui.hint}>Ideias para começar:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {IDEAS.map((idea, k) => (
                  <button
                    key={idea.name}
                    onClick={() => {
                      const row = giftRow({ ...emptyDraft(), name: idea.name, kind: idea.kind, count: idea.count ?? 2 });
                      if (typeof row !== "string") void act(() => addGift(eventId, row, k));
                    }}
                    className="rounded-full border border-hairline bg-white px-3 py-1.5 text-sm hover:border-ink/25"
                  >
                    <Plus size={13} className="mr-1 inline" />
                    {idea.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {gifts.length > 0 && (
          <ul className="mt-6 space-y-3">
            {gifts.map((g, i) => (
              <li key={g.id} className="rounded-3xl bg-paper p-5 shadow-paper" data-host-gift={g.name}>
                {editing === g.id ? (
                  <>
                    <p className="font-display text-[20px] font-semibold">Mudar presente</p>
                    <GiftForm
                      initial={draftOf(g)}
                      submit="Guardar"
                      onCancel={() => setEditing(null)}
                      onSave={(row) =>
                        act(async () => {
                          await updateGift(g.id, row);
                          setEditing(null);
                        })
                      }
                      minCount={hostTaken(g)}
                    />
                  </>
                ) : (
                  <HostGiftView
                    gift={g}
                    first={i === 0}
                    last={i === gifts.length - 1}
                    onUp={() => move(i, -1)}
                    onDown={() => move(i, 1)}
                    onEdit={() => setEditing(g.id)}
                    onDelete={() => (g.picks.length ? setRemoving(g) : void act(() => deleteGift(g.id)))}
                    onFree={(guestId) => act(() => removePick(g.id, guestId))}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
      </div>

      {removing && (
        <Modal
          title={`Apagar «${removing.name}»?`}
          description={`${removing.picks.map((p) => p.name).join(", ")} já ${removing.picks.length === 1 ? "escolheu" : "escolheram"} este presente. A escolha desaparece com ele.`}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button className={ui.ghost} onClick={() => setRemoving(null)}>
                Cancelar
              </button>
              <button
                className={ui.primary}
                onClick={() =>
                  act(async () => {
                    await deleteGift(removing.id);
                    setRemoving(null);
                  })
                }
              >
                Apagar
              </button>
            </>
          }
        >
          <p className="text-sm text-ink/80">Se puder, avise quem o escolheu.</p>
        </Modal>
      )}
    </Shell>
  );
}

function HostGiftView({
  gift: g,
  first,
  last,
  onUp,
  onDown,
  onEdit,
  onDelete,
  onFree,
}: {
  gift: HostGift;
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onFree: (guestId: string) => void;
}) {
  const kind = giftKind(g);
  const taken = hostTaken(g);
  const status =
    kind === "open"
      ? `Sem limite · ${taken === 1 ? "1 pessoa oferece" : `${taken} pessoas oferecem`}`
      : kind === "many"
        ? `${taken} de ${g.quantity}${taken >= g.quantity! ? " · completo" : ""}`
        : taken
          ? "Escolhido"
          : "Ainda livre";
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-wine-soft text-wine">
          <Gift size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[20px] font-semibold leading-tight">{g.name}</p>
          {g.note && <p className="mt-0.5 text-[13px] text-ink/75">{g.note}</p>}
          {g.url && (
            <a href={g.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 block truncate text-[13px] text-wine underline underline-offset-2">
              {g.url}
            </a>
          )}
          <p className={`mt-1 text-[13px] ${taken ? "font-medium text-wine" : "text-muted"}`} data-host-gift-status>
            {status}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <button className={ui.icon} onClick={onUp} disabled={first} aria-label="Subir">
            <ArrowUp size={16} />
          </button>
          <button className={ui.icon} onClick={onDown} disabled={last} aria-label="Descer">
            <ArrowDown size={16} />
          </button>
          <button className={ui.icon} onClick={onEdit} aria-label={`Mudar ${g.name}`}>
            <Pencil size={16} />
          </button>
          <button className={ui.icon} onClick={onDelete} aria-label={`Apagar ${g.name}`}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      {g.picks.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5 border-t border-hairline pt-3" aria-label={`Quem oferece ${g.name}`}>
          {g.picks.map((p) => (
            <li key={p.guestId} className="flex items-center gap-1 rounded-full bg-linen py-0.5 pl-3 pr-1 text-[13px]" data-pick={p.name}>
              {kind === "many" ? `${p.name} · ${p.quantity}` : p.name}
              <button
                onClick={() => onFree(p.guestId)}
                className="flex h-6 w-6 items-center justify-center rounded-full text-muted hover:bg-white hover:text-ink"
                aria-label={`Tirar a escolha de ${p.name}`}
                title="Tirar a escolha (ex.: mudou de ideias por telefone)"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Name, note, shop link and how it is wanted: once, several, or by anyone. */
function GiftForm({
  initial,
  submit,
  onSave,
  onCancel,
  minCount = 0,
}: {
  initial?: GiftDraft;
  submit: string;
  onSave: (row: Exclude<ReturnType<typeof giftRow>, string>) => void;
  onCancel?: () => void;
  /** Already chosen: the number wanted can't go below it. */
  minCount?: number;
}) {
  const [d, setD] = useState<GiftDraft>(initial ?? emptyDraft());
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<GiftDraft>) => setD((x) => ({ ...x, ...patch }));
  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const row = giftRow(d);
        if (typeof row === "string") return setProblem(row);
        if (row.quantity !== null && row.quantity < minCount) return setProblem(`Já foram escolhidos ${minCount}: não pode pedir menos.`);
        setProblem(null);
        onSave(row);
      }}
    >
      <label className={ui.label}>
        Presente
        <input value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Jogo de panelas" maxLength={200} className={`${ui.input} mt-1.5`} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={ui.label}>
          Nota <span className="font-normal text-muted">(opcional)</span>
          <input value={d.note} onChange={(e) => set({ note: e.target.value })} placeholder="Cor, tamanho, marca…" maxLength={500} className={`${ui.input} mt-1.5`} />
        </label>
        <label className={ui.label}>
          Onde comprar <span className="font-normal text-muted">(opcional)</span>
          <input value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="Link da loja" inputMode="url" className={`${ui.input} mt-1.5`} />
        </label>
      </div>
      <div>
        <p className={ui.label}>Quantos</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          <div className="min-w-72 flex-1">
            <Segmented<GiftKind>
              label="Quantos"
              value={d.kind}
              onChange={(kind) => set({ kind })}
              options={[
                { value: "one", label: "Um só", title: "Um só: só uma pessoa o oferece" },
                { value: "many", label: "Vários", title: "Vários: cada pessoa diz quantos oferece" },
                { value: "open", label: "Sem limite", title: "Sem limite: várias pessoas podem oferecer" },
              ]}
            />
          </div>
          {d.kind === "many" && (
            <input
              aria-label="Quantos se pedem"
              inputMode="numeric"
              value={d.count || ""}
              onChange={(e) => set({ count: parseInt(e.target.value.replace(/\D/g, ""), 10) || 0 })}
              className={`${ui.input} w-20 text-center tabular-nums`}
            />
          )}
        </div>
        <p className={`${ui.hint} mt-1.5`}>
          {d.kind === "one"
            ? "Quando alguém o escolhe, os outros já não podem."
            : d.kind === "many"
              ? "Cada convidado diz quantos oferece, até chegar ao número pedido."
              : "Vários convidados podem escolher o mesmo (ex.: uma contribuição)."}
        </p>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" className={ui.ghost} onClick={onCancel}>
            Cancelar
          </button>
        )}
        <button type="submit" className={ui.primary}>
          {submit}
        </button>
      </div>
    </form>
  );
}
