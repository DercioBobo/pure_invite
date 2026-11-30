import type { Font } from "@pdf-lib/fontkit";
import type { IconMode, IconName, IconPos } from "./icons";
import type { WhatsApp } from "./whatsapp";

export type Align = "left" | "center" | "right";
export type VAlign = "top" | "middle" | "bottom";
export type Fit = "shrink" | "wrap";
export type FieldKind = "text" | "qr" | "image";

/**
 * A text field placed on the design.
 * Positions and sizes are in PDF points (1/72 inch), origin top-left of the page,
 * independent of screen zoom.
 */
export interface Field {
  id: string;
  /** "text" draws the value; "qr" a QR code of the guest's personal link; "image" a picture (the same on every invite). */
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
  /** Used instead of suffix when the value is 1: "1 pessoa" / "2 pessoas". Empty = always suffix. */
  suffixOne: string;
  uppercase: boolean;
  /** Extra space after each letter, in 1/1000 of the font size. */
  letterSpacing: number;
  fit: Fit;
  maxLines: number;
  lineHeight: number;
  /**
   * Text only: a "Link" element. Its own text ("Confirmar presença") is drawn, and the
   * guest's personal link is behind it (clickable in the PDF). "gifts": the guest's own
   * page of the gift list (their link + /presentes).
   */
  link?: boolean | "gifts";
  /** Text only: a link of the user's own (any https address), the same on every invite. */
  href?: string;
  /**
   * Text only: a "Local" element. Its own text is drawn with the venue's map behind it,
   * the same on every invite. A pasted link, or an address searched on Google Maps.
   */
  map?: string;
  /** Text only: a "WhatsApp" element. Its own text, with a wa.me link to the hosts and a message written for each guest. */
  whatsapp?: WhatsApp;
  /** Text only: the icon that goes with this element (Local, Link and the map have theirs already). */
  icon?: IconName;
  /** Text only: just the text (default), the icon before the text, or just the icon. */
  iconMode?: IconMode;
  /** Text only, with "both": where the icon goes (before the text by default). */
  iconPos?: IconPos;
  /** QR only: white square behind the code so it scans on dark designs. */
  qrBackground: boolean;
  /** Image only: the picture as a data URL (PNG or JPEG), drawn to fit inside the box. */
  image?: string;
  /** Image only: the picture's width / height. */
  imageRatio?: number;
  /**
   * Only on some invites: those whose `column` equals `value` (ignoring case and
   * accents), or, with an empty value, those where the column has anything written.
   * Absent = on every invite.
   */
  showIf?: { column: string; value: string } | null;
  /**
   * Text only: a text of the invitation itself (a template's title, date, place…). It is never
   * linked to a guest-list column automatically; the user can still pick one in the panel.
   */
  fixed?: boolean;
  /** Came with a template: choosing another template replaces these elements. */
  fromTemplate?: boolean;
}

/** Defaults for options added after the first version (old saves lack them). */
export const FIELD_DEFAULTS = {
  kind: "text",
  qrBackground: true,
  vAlign: "middle",
  prefix: "",
  suffix: "",
  suffixOne: "",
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
