import type { Metadata } from "next";
import NewEvent from "@/components/NewEvent";

export const metadata: Metadata = { title: "Novo evento · Pure Invite" };

/** The guided start of a new event: type, name and date, place, deadline (all optional). */
export default function NewEventPage() {
  return <NewEvent />;
}
