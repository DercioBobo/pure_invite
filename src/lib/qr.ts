import QRCode from "qrcode";
import type { Box } from "./layout";

/** Virtual guest-list column holding each guest's personal RSVP link. */
export const LINK_COLUMN = "__link";
export const LINK_COLUMN_LABEL = "🔗 Link do convite";

/** Shown in the editor before real links exist; same length as a real link. */
export const placeholderLink = (origin: string) => `${origin}/r/0000000000000000000000`;

/** Printed QR codes below ~2 cm become hard to scan. */
export const MIN_QR_PT = (20 / 25.4) * 72;
/** White margin around the code, in modules (the spec asks for 4; 2 is fine on a white box). */
const QUIET = 2;

export interface QrLayout {
  /** Top-left of the code area (including quiet zone), in points from the page's top-left. */
  x: number;
  y: number;
  size: number;
  /** Points per module. */
  module: number;
  /** Dark modules as one SVG path in module units, already offset by the quiet zone. */
  path: string;
}

const matrixCache = new Map<string, { size: number; path: string }>();

/** The QR matrix for a text as an SVG path ("M x y h1 v1 h-1 z" per run of dark modules). */
export function qrPath(text: string): { size: number; path: string } {
  let m = matrixCache.get(text);
  if (!m) {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const data = qr.modules.data;
    let path = "";
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!data[r * n + c]) {
          c++;
          continue;
        }
        const start = c;
        while (c < n && data[r * n + c]) c++;
        path += `M${start + QUIET} ${r + QUIET}h${c - start}v1h${start - c}z`;
      }
    }
    m = { size: n + 2 * QUIET, path };
    if (matrixCache.size > 500) matrixCache.clear();
    matrixCache.set(text, m);
  }
  return m;
}

/** Fits a square QR code (with quiet zone) centred in the field's box. Shared by preview and PDF. */
export function layoutQr(text: string, box: Box): QrLayout {
  const { size: modules, path } = qrPath(text);
  const size = Math.min(box.w, box.h);
  return {
    x: box.x + (box.w - size) / 2,
    y: box.y + (box.h - size) / 2,
    size,
    module: size / modules,
    path,
  };
}
