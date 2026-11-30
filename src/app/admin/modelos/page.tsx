import type { Metadata } from "next";
import TemplatesAdmin from "@/components/TemplatesAdmin";

export const metadata: Metadata = { title: "Modelos · Administração · Pure Invite", robots: { index: false, follow: false } };

/** Admin area: managing the invitation templates. Access is checked against public.admins. */
export default function AdminTemplatesPage() {
  return <TemplatesAdmin />;
}
