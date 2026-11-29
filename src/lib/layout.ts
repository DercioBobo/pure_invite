import type { Font, Glyph } from "@pdf-lib/fontkit";
import type { Align, Field, Fit, VAlign } from "./types";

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
  vAlign?: VAlign;
  fit?: Fit;
  /** Wrap mode only. */
  maxLines?: number;
  /** Wrap mode only: baseline-to-baseline distance as a multiple of the font size. */
  lineHeight?: number;
  /** Extra space after each letter, in 1/1000 of the font size (like Canva). */
  letterSpacing?: number;
}

export interface LaidLine {
  text: string;
  /** Left edge, in points from the page's left edge. */
  x: number;
  /** Baseline, in points from the page's TOP edge. */
  baseline: number;
  width: number;
  glyphs: Glyph[];
  /** x of each glyph's origin, in points from the page's left edge. */
  positions: number[];
}

export interface TextLayout {
  size: number;
  /** Font units → points. */
  scale: number;
  /** Letter spacing in points (applied after every glyph, as PDF's Tc does). */
  spacing: number;
  lines: LaidLine[];
  /** True when even minSize does not fit in the box. */
  overflow: boolean;
}

/** What a field actually prints for a value: prefix/suffix only around a non-empty value, then case. */
export function displayText(
  field: Pick<Field, "prefix" | "suffix" | "uppercase"> & { suffixOne?: string },
  raw: string,
): string {
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value) return "";
  const suffix = value === "1" && field.suffixOne ? field.suffixOne : (field.suffix ?? "");
  const text = `${field.prefix ?? ""}${value}${suffix}`.replace(/\s+/g, " ").trim();
  return field.uppercase ? text.toLocaleUpperCase("pt-PT") : text;
}

/**
 * Lays out text inside a box. Used by BOTH the on-screen preview and the PDF
 * generator, so the two cannot drift apart. Glyphs advance by their plain
 * advance widths plus letter spacing (no kerning), exactly how pdf-lib writes
 * text with a character-spacing operator.
 *
 * - "shrink": one line, font size reduced until it fits.
 * - "wrap":   words wrap onto up to maxLines lines; the size shrinks only if needed.
 */
export function layoutText(font: Font, rawText: string, box: Box, style: FitStyle): TextLayout {
  const text = rawText.replace(/\s+/g, " ").trim();
  const upm = font.unitsPerEm;
  const lineUnits = font.ascent - font.descent; // descent is negative
  const ls = (style.letterSpacing ?? 0) / 1000;
  const fit = style.fit ?? "shrink";
  const maxLines = Math.max(1, Math.floor(style.maxLines ?? 2));
  const lineHeight = style.lineHeight ?? 1.2;

  // Width at size 1 pt of a run of glyphs: advances + spacing between letters.
  const measureCache = new Map<string, { adv: number; count: number }>();
  const measure = (s: string) => {
    let m = measureCache.get(s);
    if (!m) {
      const glyphs = s ? font.layout(s).glyphs : [];
      m = { adv: glyphs.reduce((sum, g) => sum + g.advanceWidth, 0), count: glyphs.length };
      measureCache.set(s, m);
    }
    return m;
  };
  const unitWidth = (s: string) => {
    const { adv, count } = measure(s);
    return adv / upm + Math.max(0, count - 1) * ls;
  };
  const blockHeight = (n: number, size: number) => (size * lineUnits) / upm + (n - 1) * size * lineHeight;

  let lines: string[] = text ? [text] : [];
  let size = style.maxSize;
  let overflow = false;

  if (fit === "wrap" && text) {
    const words = text.split(" ");
    const breakLines = (s: number) => {
      const out: string[] = [];
      let cur = "";
      for (const w of words) {
        const next = cur ? `${cur} ${w}` : w;
        if (!cur || unitWidth(next) * s <= box.w) cur = next;
        else {
          out.push(cur);
          cur = w;
        }
      }
      if (cur) out.push(cur);
      return out;
    };
    const fits = (s: number) => {
      const ls_ = breakLines(s);
      return ls_.length <= maxLines && ls_.every((l) => unitWidth(l) * s <= box.w + 1e-6) && blockHeight(ls_.length, s) <= box.h + 1e-6;
    };

    if (!fits(size)) {
      if (!fits(style.minSize)) {
        overflow = true;
        size = style.minSize;
      } else {
        let lo = style.minSize;
        let hi = size;
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) / 2;
          if (fits(mid)) lo = mid;
          else hi = mid;
        }
        size = lo;
      }
    }
    lines = breakLines(size);
  } else if (text) {
    const uw = unitWidth(text);
    if (uw > 0) size = Math.min(size, box.w / uw);
    size = Math.min(size, (box.h * upm) / lineUnits);
    if (size < style.minSize) {
      overflow = true;
      size = style.minSize;
    }
  }

  const scale = size / upm;
  const spacing = ls * size;
  const blockH = lines.length ? blockHeight(lines.length, size) : 0;
  const vAlign = style.vAlign ?? "middle";
  const top = vAlign === "top" ? box.y : vAlign === "bottom" ? box.y + box.h - blockH : box.y + (box.h - blockH) / 2;

  const laid = lines.map((lineText, i): LaidLine => {
    // Re-layout the final line exactly as pdf-lib will encode it.
    const glyphs = font.layout(lineText).glyphs;
    const width = glyphs.reduce((sum, g) => sum + g.advanceWidth * scale, 0) + Math.max(0, glyphs.length - 1) * spacing;
    let x = box.x + (box.w - width) / 2;
    if (style.align === "left") x = box.x;
    if (style.align === "right") x = box.x + box.w - width;
    const positions: number[] = [];
    let pen = x;
    for (const g of glyphs) {
      positions.push(pen);
      pen += g.advanceWidth * scale + spacing;
    }
    return { text: lineText, x, baseline: top + font.ascent * scale + i * size * lineHeight, width, glyphs, positions };
  });

  return { size, scale, spacing, lines: laid, overflow };
}

/** Lays out a field for one value (prefix, suffix and uppercase applied). */
export function layoutField(font: Font, field: Field, rawValue: string): TextLayout {
  return layoutText(font, displayText(field, rawValue), field, field);
}

/** Top-left (screen/editor) y → PDF y (origin bottom-left). The one conversion. */
export function toPdfY(pageHeight: number, topY: number): number {
  return pageHeight - topY;
}

export const PT_PER_MM = 72 / 25.4;
