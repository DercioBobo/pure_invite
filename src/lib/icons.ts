// Small line icons printed next to a text ("📍 Jardim Tunduru"). Drawn as strokes on a
// 24 × 24 grid (the same outlines as the editor's buttons), in the text's colour.
import type { Field } from "./types";

export type IconName = "map" | "confirm" | "table" | "people" | "whatsapp";
export type IconMode = "text" | "both" | "icon";
/** Where the icon goes next to the text: before, after, above or below it. */
export type IconPos = "left" | "right" | "top" | "bottom";

/** A circle as two arcs (PDF paths have no circle command). */
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;

export const ICON_PATHS: Record<IconName, string> = {
  map: `M20 10C20 14.993 14.461 20.193 12.601 21.799A1 1 0 0 1 11.399 21.799C9.539 20.193 4 14.993 4 10A8 8 0 0 1 20 10Z${circle(12, 10, 3)}`,
  // A person with a check: «Confirmar presença».
  confirm: `M16 11L18 13L22 9M16 21V19A4 4 0 0 0 12 15H6A4 4 0 0 0 2 19V21${circle(9, 7, 4)}`,
  table:
    "M19 9V6A2 2 0 0 0 17 4H7A2 2 0 0 0 5 6V9M3 16A2 2 0 0 0 5 18H19A2 2 0 0 0 21 16V11A2 2 0 0 0 17 11V12.5A0.5 0.5 0 0 1 16.5 13H7.5A0.5 0.5 0 0 1 7 12.5V11A2 2 0 0 0 3 11ZM5 18V20M19 18V20",
  people: `M18 21A8 8 0 0 0 2 21${circle(10, 8, 5)}M22 20C22 16.63 20 13.5 18 12A5 5 0 0 0 17.55 3.7`,
  // The WhatsApp logo (filled, not stroked).
  whatsapp:
    "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347M12.051 21.785h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884M20.464 3.488A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z",
};

/** The grid the paths are drawn on, and their line width on it. */
export const ICON_GRID = 24;
export const ICON_STROKE = 2;

/** Icons drawn as a filled shape (a logo) rather than as lines. */
export const ICON_FILLED: ReadonlySet<IconName> = new Set<IconName>(["whatsapp"]);

/** The icon an element has: its own, or the one that goes with what it is. */
export function fieldIcon(f: Pick<Field, "icon" | "map" | "link" | "whatsapp">): IconName | null {
  return f.icon ?? (f.map !== undefined ? "map" : f.link ? "confirm" : f.whatsapp ? "whatsapp" : null);
}

/** How the element shows its icon ("text" = no icon). */
export function iconModeOf(f: Pick<Field, "icon" | "map" | "link" | "whatsapp" | "iconMode">): IconMode {
  return fieldIcon(f) ? (f.iconMode ?? "text") : "text";
}
