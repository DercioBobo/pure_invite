import type { Metadata } from "next";
import { Suspense } from "react";
import Dashboard from "@/components/Dashboard";

export const metadata: Metadata = { title: "Respostas · Pure Invite", robots: { index: false, follow: false } };

/** The host's live view of guests' answers for one event. */
export default function EventAnswersPage({ params }: PageProps<"/evento/[eventId]/respostas">) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-linen" />}>
      <WithParams params={params} />
    </Suspense>
  );
}

async function WithParams({ params }: Pick<PageProps<"/evento/[eventId]/respostas">, "params">) {
  const { eventId } = await params;
  return <Dashboard eventId={eventId} />;
}
