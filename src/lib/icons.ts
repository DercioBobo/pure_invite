// Small line icons printed next to a text ("📍 Jardim Tunduru"). Drawn as strokes on a
// 24 × 24 grid (the same outlines as the editor's buttons), in the text's colour.
import type { Field } from "./types";

export type IconName = "map" | "link" | "table" | "people";
export type IconMode = "text" | "both" | "icon";
/** Where the icon goes next to the text: before, after, above or below it. */
export type IconPos = "left" | "right" | "top" | "bottom";

/** A circle as two arcs (PDF paths have no circle command). */
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;

export const ICON_PATHS: Record<IconName, string> = {
  map: `M20 10C20 14.993 14.461 20.193 12.601 21.799A1 1 0 0 1 11.399 21.799C9.539 20.193 4 14.993 4 10A8 8 0 0 1 20 10Z${circle(12, 10, 3)}`,
  link: "M10 13A5 5 0 0 0 17.54 13.54L20.54 10.54A5 5 0 0 0 13.47 3.47L11.75 5.18M14 11A5 5 0 0 0 6.46 10.46L3.46 13.46A5 5 0 0 0 10.53 20.53L12.24 18.82",
  table:
    "M19 9V6A2 2 0 0 0 17 4H7A2 2 0 0 0 5 6V9M3 16A2 2 0 0 0 5 18H19A2 2 0 0 0 21 16V11A2 2 0 0 0 17 11V12.5A0.5 0.5 0 0 1 16.5 13H7.5A0.5 0.5 0 0 1 7 12.5V11A2 2 0 0 0 3 11ZM5 18V20M19 18V20",
  people: `M18 21A8 8 0 0 0 2 21${circle(10, 8, 5)}M22 20C22 16.63 20 13.5 18 12A5 5 0 0 0 17.55 3.7`,
};

/** The grid the paths are drawn on, and their line width on it. */
export const ICON_GRID = 24;
export const ICON_STROKE = 2;

/** The icon an element has: its own, or the one that goes with what it is. */
export function fieldIcon(f: Pick<Field, "icon" | "map" | "link">): IconName | null {
  return f.icon ?? (f.map !== undefined ? "map" : f.link ? "link" : null);
}

/** How the element shows its icon ("text" = no icon). */
export function iconModeOf(f: Pick<Field, "icon" | "map" | "link" | "iconMode">): IconMode {
  return fieldIcon(f) ? (f.iconMode ?? "text") : "text";
}
