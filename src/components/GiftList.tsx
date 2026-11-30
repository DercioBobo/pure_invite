"use client";

import { Check, ExternalLink, Gift, LoaderCircle, Minus, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { pickGift } from "@/app/r/[token]/actions";
import { canTake, giftKind, giftStatus, isFull, pickError, type GiftsView, type GuestGift } from "@/lib/gifts";
import { ui } from "./ui";

/** The gifts, each with what is left and the guest's own choice (which they can change). */
export default function GiftList({ token, view }: { token: string; view: GiftsView }) {
  const mine = view.gifts.filter((g) => g.mine > 0);
  return (
    <>
      {mine.length > 0 && (
        <section className="mt-6 rounded-3xl bg-wine-soft px-5 py-4 text-wine" data-my-gifts={mine.length}>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Gift size={17} /> Vai oferecer
          </p>
          <ul className="mt-1.5 space-y-0.5 text-[15px]">
            {mine.map((g) => (
              <li key={g.id}>
                {giftKind(g) === "many" ? `${g.mine} × ` : ""}
                {g.name}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!view.can_pick && <p className="mt-6 rounded-2xl bg-paper px-5 py-4 text-center text-sm text-muted shadow-paper">A lista de presentes já fechou.</p>}
      <ul className="mt-6 space-y-3">
        {view.gifts.map((g) => (
          <GiftCard key={g.id} token={token} gift={g} canPick={view.can_pick} />
        ))}
      </ul>
    </>
  );
}

function GiftCard({ token, gift: g, canPick }: { token: string; gift: GuestGift; canPick: boolean }) {
  const kind = giftKind(g);
  const max = canTake(g);
  const [count, setCount] = useState(Math.max(1, Math.min(g.mine || 1, max || 1)));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const takenByOthers = isFull(g) && g.mine === 0;
  const want = Math.min(count, max);

  const save = (quantity: number) =>
    start(async () => {
      setError(null);
      const r = await pickGift(token, g.id, quantity);
      if (!r.ok) setError(pickError(r));
    });

  return (
    <li
      className={`rounded-3xl bg-paper p-5 shadow-paper transition-opacity ${takenByOthers ? "opacity-60" : ""}`}
      data-gift={g.name}
      data-gift-taken={g.taken}
      data-gift-mine={g.mine}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-[21px] font-semibold leading-tight">{g.name}</p>
          {g.note && <p className="mt-1 text-[14px] leading-relaxed text-ink/75">{g.note}</p>}
          {g.url && (
            <a href={g.url} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-wine underline underline-offset-2">
              Ver onde comprar <ExternalLink size={13} />
            </a>
          )}
        </div>
        {g.mine > 0 && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wine text-white" aria-label="Escolhido por si">
            <Check size={17} strokeWidth={2.5} />
          </span>
        )}
      </div>

      {kind === "many" && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-linen" aria-hidden>
          <span className="block h-full rounded-full bg-wine" style={{ width: `${Math.min(100, (g.taken / g.quantity!) * 100)}%` }} />
        </div>
      )}
      <p className={`mt-2 text-[13px] ${takenByOthers ? "text-muted" : "text-ink/70"}`} data-gift-status>
        {giftStatus(g)}
        {kind === "many" && g.mine > 0 ? ` · ${g.mine} seus` : ""}
      </p>

      {canPick && !takenByOthers && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {kind === "many" && (
            <div className="flex items-center gap-1 rounded-2xl border border-hairline bg-white p-1" role="group" aria-label={`Quantos ${g.name}`}>
              <button type="button" className={`${ui.icon} h-9 w-9`} onClick={() => setCount(Math.max(1, want - 1))} disabled={want <= 1 || pending} aria-label="Menos um">
                <Minus size={16} />
              </button>
              <span className="w-8 text-center text-[17px] font-semibold tabular-nums" data-gift-count>
                {want}
              </span>
              <button type="button" className={`${ui.icon} h-9 w-9`} onClick={() => setCount(Math.min(max, want + 1))} disabled={want >= max || pending} aria-label="Mais um">
                <Plus size={16} />
              </button>
            </div>
          )}
          {g.mine === 0 ? (
            <button type="button" onClick={() => save(want)} disabled={pending} className={`${ui.primary} flex-1 py-2.5`}>
              {pending ? <LoaderCircle size={17} className="animate-spin" /> : <Gift size={17} />}
              {kind === "open" && g.taken > 0 ? "Também quero oferecer" : "Vou oferecer"}
            </button>
          ) : (
            <>
              {kind === "many" && want !== g.mine && (
                <button type="button" onClick={() => save(want)} disabled={pending} className={`${ui.primary} flex-1 py-2.5`}>
                  {pending && <LoaderCircle size={17} className="animate-spin" />} Mudar para {want}
                </button>
              )}
              <button type="button" onClick={() => save(0)} disabled={pending} className={`${ui.ghost} py-2.5`}>
                Já não vou oferecer
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
