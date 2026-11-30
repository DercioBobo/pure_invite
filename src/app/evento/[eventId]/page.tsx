import type { Metadata } from "next";
import { Suspense } from "react";
import EventHub from "@/components/EventHub";

export const metadata: Metadata = { title: "Evento · Pure Invite", robots: { index: false, follow: false } };

/** One event of the host: when and where, the answers so far, and the way to each part. */
export default function EventPage({ params }: PageProps<"/evento/[eventId]">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-linen" />}>
      <WithParams params={params} />
    </Suspense>
  );
}

async function WithParams({ params }: Pick<PageProps<"/evento/[eventId]">, "params">) {
  const { eventId } = await params;
  return <EventHub eventId={eventId} />;
}
