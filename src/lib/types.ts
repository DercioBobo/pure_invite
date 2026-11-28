import type { Font } from "@pdf-lib/fontkit";

export type Align = "left" | "center" | "right";

/**
 * A text field placed on the design.
 * Positions and sizes are in PDF points (1/72 inch), origin top-left of the page,
 * independent of screen zoom.
 */
export interface Field {
  id: string;
  label: string;
  /** Fixed text, or the preview text while no guest list is loaded. */
  text: string;
  /** Guest-list column this field takes its value from; null = fixed text. */
  column: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  fontId: string;
  /** Font size used when the text fits; it shrinks down to minSize if not. */
  maxSize: number;
  minSize: number;
  color: string; // #rrggbb
  align: Align;
}

export interface Design {
  kind: "pdf" | "png" | "jpg";
  name: string;
  bytes: Uint8Array;
  /** Page of the source PDF used as background (0-based). */
  pageIndex: number;
  widthPt: number;
  heightPt: number;
}

export interface LoadedFont {
  id: string;
  bytes: Uint8Array;
  font: Font;
}

export type FontSet = Record<string, LoadedFont>;
