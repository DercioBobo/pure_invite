import type { Metadata } from "next";
import { Suspense } from "react";
import GiftsManager from "@/components/GiftsManager";

export const metadata: Metadata = { title: "Lista de presentes · Pure Invite", robots: { index: false, follow: false } };

/** The host's gift list for one event: what they would like, and who gives what. */
export default function EventGiftsPage({ params }: PageProps<"/evento/[eventId]/presentes">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-linen" />}>
      <WithParams params={params} />
    </Suspense>
  );
}

async function WithParams({ params }: Pick<PageProps<"/evento/[eventId]/presentes">, "params">) {
  const { eventId } = await params;
  return <GiftsManager eventId={eventId} />;
}
