import type { TemplateCategory } from "./standardTemplates";

export type EventType = "wedding" | "birthday" | "anniversary" | "graduation" | "baptism" | "baby_shower" | "corporate" | "other";

export interface EventTypeInfo {
  id: EventType;
  label: string;
  /** Which templates suit it ("all" = no filter). */
  category: TemplateCategory | "all";
  /** An example name for the new-event form. */
  example: string;
}

/** The kinds of event, as the database's `events.type` allows them. */
export const EVENT_TYPES: EventTypeInfo[] = [
  { id: "wedding", label: "Casamento", category: "casamento", example: "Casamento da Ana e do João" },
  { id: "birthday", label: "Aniversário", category: "aniversario", example: "50 anos da Dona Maria" },
  { id: "baptism", label: "Batizado", category: "batizado", example: "Batizado do Tomás" },
  { id: "anniversary", label: "Bodas", category: "casamento", example: "Bodas de prata da Rosa e do Carlos" },
  { id: "graduation", label: "Graduação", category: "all", example: "Graduação da Sara" },
  { id: "baby_shower", label: "Chá de bebé", category: "all", example: "Chá de bebé da Lúcia" },
  { id: "corporate", label: "Empresa / gala", category: "corporativo", example: "Jantar de gala 2027" },
  { id: "other", label: "Outro", category: "all", example: "A nossa festa" },
];

export const eventType = (id: string | null | undefined): EventTypeInfo =>
  EVENT_TYPES.find((t) => t.id === id) ?? EVENT_TYPES[EVENT_TYPES.length - 1];
