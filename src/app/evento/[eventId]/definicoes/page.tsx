import type { Metadata } from "next";
import { Suspense } from "react";
import EventSettings from "@/components/EventSettings";

export const metadata: Metadata = { title: "Definições do evento · Pure Invite", robots: { index: false, follow: false } };

/** The event's settings: name, type, date, place, deadline, what guests are asked. */
export default function EventSettingsPage({ params }: PageProps<"/evento/[eventId]/definicoes">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-linen" />}>
      <WithParams params={params} />
    </Suspense>
  );
}

async function WithParams({ params }: Pick<PageProps<"/evento/[eventId]/definicoes">, "params">) {
  const { eventId } = await params;
  return <EventSettings eventId={eventId} />;
}
