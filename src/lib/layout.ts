import type { Font, Glyph } from "@pdf-lib/fontkit";
import type { Align } from "./types";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FitStyle {
  maxSize: number;
  minSize: number;
  align: Align;
}

export interface LineLayout {
  /** The text actually drawn (whitespace collapsed, single line). */
  text: string;
  size: number;
  /** Font units → points. */
  scale: number;
  /** Left edge of the text, in points from the page's left edge. */
  x: number;
  /** Baseline, in points from the page's TOP edge. */
  baseline: number;
  width: number;
  /** True when even minSize does not fit in the box. */
  overflow: boolean;
  glyphs: Glyph[];
  /** x of each glyph's origin, in points from the page's left edge. */
  positions: number[];
}

/**
 * Lays out one line of text inside a box: shrink-to-fit between maxSize and
 * minSize, horizontal alignment, vertically centred on the font's line box.
 *
 * This single function is used by BOTH the on-screen preview and the PDF
 * generator. Glyphs are advanced by their plain advance widths (no kerning),
 * which is exactly how pdf-lib writes text, so the two cannot drift apart.
 */
export function layoutLine(font: Font, rawText: string, box: Box, style: FitStyle): LineLayout {
  const text = rawText.replace(/\s+/g, " ").trim();
  const upm = font.unitsPerEm;
  const glyphs = text ? font.layout(text).glyphs : [];
  const advanceUnits = glyphs.reduce((sum, g) => sum + g.advanceWidth, 0);
  const lineUnits = font.ascent - font.descent; // descent is negative

  let size = style.maxSize;
  if (advanceUnits > 0) size = Math.min(size, (box.w * upm) / advanceUnits);
  size = Math.min(size, (box.h * upm) / lineUnits);

  const overflow = size < style.minSize;
  if (overflow) size = style.minSize;

  const scale = size / upm;
  const width = advanceUnits * scale;

  let x = box.x + (box.w - width) / 2;
  if (style.align === "left") x = box.x;
  if (style.align === "right") x = box.x + box.w - width;

  const lineHeight = lineUnits * scale;
  const baseline = box.y + (box.h - lineHeight) / 2 + font.ascent * scale;

  const positions: number[] = [];
  let pen = x;
  for (const g of glyphs) {
    positions.push(pen);
    pen += g.advanceWidth * scale;
  }

  return { text, size, scale, x, baseline, width, overflow, glyphs, positions };
}

/** Top-left (screen/editor) y → PDF y (origin bottom-left). The one conversion. */
export function toPdfY(pageHeight: number, topY: number): number {
  return pageHeight - topY;
}

export const PT_PER_MM = 72 / 25.4;
