import type { Metadata } from "next";
import Editor from "@/components/Editor";

export const metadata: Metadata = { title: "Criar convites · Pure Invite" };

/** The invitation editor (the front page lives at /). */
export default function CreatePage() {
  return <Editor />;
}
