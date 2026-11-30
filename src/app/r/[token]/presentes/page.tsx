import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import GiftList from "@/components/GiftList";
import type { GiftsView } from "@/lib/gifts";
import { createClient } from "@/lib/supabase/server";

// Personal pages must never appear in search results.
export const metadata: Metadata = { title: "Lista de presentes", robots: { index: false, follow: false } };

/** One guest's page of the gift list: what the hosts would like, and what is still free. */
export default function GiftsPage({ params }: PageProps<"/r/[token]/presentes">) {
  return (
    <main className="min-h-screen bg-linen px-4 py-8 text-ink sm:py-14">
      <div className="mx-auto w-full max-w-md">
        <Suspense fallback={<p className="pt-20 text-center text-muted">A abrir a lista…</p>}>
          <Gifts params={params} />
        </Suspense>
        <p className="mt-8 text-center font-display text-[15px] text-muted">Pure Invite</p>
      </div>
    </main>
  );
}

async function Gifts({ params }: Pick<PageProps<"/r/[token]/presentes">, "params">) {
  const { token } = await params;
  await connection(); // what is taken changes all the time: always read it now
  const supabase = await createClient();
  const { data } = await supabase.rpc("gifts_by_token", { p_token: token });
  const view = data as unknown as GiftsView | null;

  if (!view) {
    return (
      <div className="rounded-3xl bg-paper px-6 py-10 text-center shadow-paper">
        <h1 className="font-display text-[28px] font-semibold">Este convite não é válido</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">O link pode estar incompleto ou ter sido substituído. Peça um novo aos anfitriões.</p>
      </div>
    );
  }

  return (
    <>
      <Link href={`/r/${token}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-wine">
        <ArrowLeft size={16} /> Voltar ao convite
      </Link>
      <header className="rounded-3xl bg-paper px-6 pb-7 pt-9 text-center shadow-paper">
        <p className="text-[15px] text-muted">{view.event.name}</p>
        <h1 className="mt-1 font-display text-[36px] font-semibold leading-[1.1]">Lista de presentes</h1>
        <p className="mx-auto mt-3 max-w-xs text-[14px] leading-relaxed text-muted">
          Escolha o que gostaria de oferecer. Os outros convidados veem o que já foi escolhido, mas nunca quem escolheu.
        </p>
      </header>
      {view.gifts.length === 0 ? (
        <p className="mt-6 rounded-3xl bg-paper px-6 py-10 text-center text-muted shadow-paper">Os anfitriões ainda não puseram presentes na lista.</p>
      ) : (
        <GiftList token={token} view={view} />
      )}
    </>
  );
}
