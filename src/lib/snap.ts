import type { Box } from "./layout";

export interface Guides {
  /** x positions of vertical guide lines (points). */
  v: number[];
  /** y positions of horizontal guide lines (points). */
  h: number[];
}

interface Page {
  w: number;
  h: number;
}

/** Edges and centres other boxes and the page offer to snap to. */
function targets(others: Box[], page: Page) {
  return {
    x: [0, page.w / 2, page.w, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])],
    y: [0, page.h / 2, page.h, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])],
  };
}

/** Finds the closest target to any of `points`; returns the shift to apply and the guide. */
function nearest(points: number[], candidates: number[], threshold: number) {
  let best: { shift: number; at: number } | null = null;
  for (const p of points) {
    for (const c of candidates) {
      const d = c - p;
      if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.shift))) best = { shift: d, at: c };
    }
  }
  return best;
}

/** Snaps a moved box's left/centre/right and top/middle/bottom to nearby targets. */
export function snapMove(box: Box, others: Box[], page: Page, threshold: number): { x: number; y: number; guides: Guides } {
  const t = targets(others, page);
  const sx = nearest([box.x, box.x + box.w / 2, box.x + box.w], t.x, threshold);
  const sy = nearest([box.y, box.y + box.h / 2, box.y + box.h], t.y, threshold);
  return {
    x: box.x + (sx?.shift ?? 0),
    y: box.y + (sy?.shift ?? 0),
    guides: { v: sx ? [sx.at] : [], h: sy ? [sy.at] : [] },
  };
}

/** Snaps a resized box's right and bottom edges to nearby targets. */
export function snapResize(box: Box, others: Box[], page: Page, threshold: number): { w: number; h: number; guides: Guides } {
  const t = targets(others, page);
  const sx = nearest([box.x + box.w], t.x, threshold);
  const sy = nearest([box.y + box.h], t.y, threshold);
  return {
    w: box.w + (sx?.shift ?? 0),
    h: box.h + (sy?.shift ?? 0),
    guides: { v: sx ? [sx.at] : [], h: sy ? [sy.at] : [] },
  };
}
