import type { Font, Glyph } from "@pdf-lib/fontkit";
import { fieldIcon, iconModeOf } from "./icons";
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
  /** Room kept before the first line (an icon), as a multiple of the font size. */
  lead?: number;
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
  /** The element's icon: top-left corner and size, in points (page top-left origin). */
  icon?: { x: number; y: number; size: number };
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
  const lead = style.lead ?? 0;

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
        if (!cur || (unitWidth(next) + (out.length === 0 ? lead : 0)) * s <= box.w) cur = next;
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
      return (
        ls_.length <= maxLines &&
        ls_.every((l, i) => (unitWidth(l) + (i === 0 ? lead : 0)) * s <= box.w + 1e-6) &&
        blockHeight(ls_.length, s) <= box.h + 1e-6
      );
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
    const uw = unitWidth(text) + lead;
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
    const before = i === 0 ? lead * size : 0; // the icon's room, on the first line
    let x = box.x + (box.w - width - before) / 2;
    if (style.align === "left") x = box.x;
    if (style.align === "right") x = box.x + box.w - width - before;
    x += before;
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

/** The icon's size and the gap after it, as multiples of the font size. */
const ICON_EM = 1;
const ICON_GAP = 0.32;
/** "Só ícone": the icon alone is a little bigger than the letters would be. */
const ICON_ALONE = 1.4;

/**
 * Lays out a field for one value (prefix, suffix and uppercase applied), with its icon
 * when it shows one. Nothing (not even the icon) when there is no value.
 */
export function layoutField(font: Font, field: Field, rawValue: string): TextLayout {
  const text = displayText(field, rawValue);
  const mode = iconModeOf(field);
  if (mode === "text" || !fieldIcon(field) || !text) return layoutText(font, text, field, field);

  if (mode === "icon") {
    const size = Math.min(field.maxSize * ICON_ALONE, field.w, field.h);
    const x = field.align === "left" ? field.x : field.align === "right" ? field.x + field.w - size : field.x + (field.w - size) / 2;
    const vAlign = field.vAlign ?? "middle";
    const y = vAlign === "top" ? field.y : vAlign === "bottom" ? field.y + field.h - size : field.y + (field.h - size) / 2;
    return { size: field.maxSize, scale: field.maxSize / font.unitsPerEm, spacing: 0, lines: [], overflow: false, icon: { x, y, size } };
  }

  const L = layoutText(font, text, field, { ...field, lead: ICON_EM + ICON_GAP });
  const first = L.lines[0];
  if (!first) return L;
  const size = L.size * ICON_EM;
  // Centred on the middle of the small letters, just before the text.
  const middle = first.baseline - L.size * 0.36;
  return { ...L, icon: { x: first.x - (ICON_EM + ICON_GAP) * L.size, y: middle - size / 2, size } };
}

/** Top-left (screen/editor) y → PDF y (origin bottom-left). The one conversion. */
export function toPdfY(pageHeight: number, topY: number): number {
  return pageHeight - topY;
}

export const PT_PER_MM = 72 / 25.4;
