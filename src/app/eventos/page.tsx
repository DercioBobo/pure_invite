import type { Metadata } from "next";
import EventsHome from "@/components/EventsHome";

export const metadata: Metadata = { title: "Os meus eventos · Pure Invite", robots: { index: false, follow: false } };

/** Where a host lands after signing in: their events, and «Novo evento». */
export default function EventsPage() {
  return <EventsHome />;
}
