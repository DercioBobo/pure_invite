import type { Font } from "@pdf-lib/fontkit";

export type Align = "left" | "center" | "right";
export type VAlign = "top" | "middle" | "bottom";
export type Fit = "shrink" | "wrap";
export type FieldKind = "text" | "qr";

/**
 * A text field placed on the design.
 * Positions and sizes are in PDF points (1/72 inch), origin top-left of the page,
 * independent of screen zoom.
 */
export interface Field {
  id: string;
  /** "text" draws the value; "qr" draws a QR code of the guest's personal link. */
  kind: FieldKind;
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
  vAlign: VAlign;
  /** "Mesa " + "4" → "Mesa 4". Only added when the value is not empty. */
  prefix: string;
  suffix: string;
  uppercase: boolean;
  /** Extra space after each letter, in 1/1000 of the font size. */
  letterSpacing: number;
  fit: Fit;
  maxLines: number;
  lineHeight: number;
  /** QR only: white square behind the code so it scans on dark designs. */
  qrBackground: boolean;
}

/** Defaults for options added after the first version (old saves lack them). */
export const FIELD_DEFAULTS = {
  kind: "text",
  qrBackground: true,
  vAlign: "middle",
  prefix: "",
  suffix: "",
  uppercase: false,
  letterSpacing: 0,
  fit: "shrink",
  maxLines: 2,
  lineHeight: 1.2,
} as const satisfies Partial<Field>;

export function withFieldDefaults(f: Partial<Field> & Pick<Field, "id">): Field {
  return { ...FIELD_DEFAULTS, column: null, ...f } as Field;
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
