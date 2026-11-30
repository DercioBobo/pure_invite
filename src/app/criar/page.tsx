import type { Metadata } from "next";
import { Suspense } from "react";
import Editor from "@/components/Editor";
import type { Step } from "@/components/TopBar";

export const metadata: Metadata = { title: "Criar convites · Pure Invite" };

const STEP_PARAM: Record<string, Step> = { convite: "design", convidados: "guests", enviar: "generate" };

/**
 * The invitation editor (the front page lives at /).
 * /criar?evento=<id>&passo=convite|convidados|enviar opens an event of the account.
 */
export default function CreatePage({ searchParams }: PageProps<"/criar">) {
  return (
    <Suspense fallback={<div className="h-screen bg-linen" />}>
      <WithParams searchParams={searchParams} />
    </Suspense>
  );
}

async function WithParams({ searchParams }: Pick<PageProps<"/criar">, "searchParams">) {
  const { evento, passo } = await searchParams;
  const id = typeof evento === "string" && /^[0-9a-f-]{36}$/i.test(evento) ? evento : undefined;
  return <Editor openEventId={id} openAtStep={typeof passo === "string" ? STEP_PARAM[passo] : undefined} />;
}
