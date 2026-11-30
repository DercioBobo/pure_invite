"use client";

import { ImageOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { designFromPdfBytes, renderDesign } from "@/lib/design";
import { DEFAULT_FONT_ID, loadFont } from "@/lib/fonts";
import { generatePdf } from "@/lib/generate";
import { loadEventDesign } from "@/lib/sync";
import type { Design, FontSet } from "@/lib/types";

/**
 * The event's invitation as it looks, texts included (null when no design was chosen yet).
 * Drawn fresh each time: the design may have just changed in the editor.
 */
async function composed(eventId: string): Promise<Design | null> {
  const { design, fields } = await loadEventDesign(eventId);
  if (!design) return null;
  if (!fields.length) return design;
  const ids = [...new Set([DEFAULT_FONT_ID, ...fields.map((f) => f.fontId)])];
  const loaded = await Promise.all(ids.map((id) => loadFont(id).catch(() => null)));
  const fonts: FontSet = Object.fromEntries(loaded.flatMap((f) => (f ? [[f.id, f]] : [])));
  return designFromPdfBytes(await generatePdf(design, fields, fonts), design.name);
}

/** A small picture of the event's invitation, fitted in its box. */
export default function EventThumb({ eventId, size = 260, empty }: { eventId: string; size?: number; empty?: React.ReactNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "none" | "failed">("loading");

  useEffect(() => {
    let live = true;
    const el = ref.current;
    composed(eventId)
      .then(async (d) => {
        if (!live) return;
        if (!d || !el) return setState(d ? "failed" : "none");
        await renderDesign(d, el, size / Math.max(d.widthPt, d.heightPt));
        if (!live) return;
        const dpr = window.devicePixelRatio || 1;
        el.style.width = `${el.width / dpr}px`;
        setState("ok");
      })
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
    };
  }, [eventId, size]);

  return (
    <>
      <canvas ref={ref} className={`max-h-full max-w-full object-contain shadow-sm ${state === "ok" ? "" : "hidden"}`} data-event-thumb={state} />
      {state === "loading" && <span className="h-3/4 w-2/3 animate-pulse rounded-md bg-linen" />}
      {state === "none" && (empty ?? <span className="text-xs text-muted">Sem design</span>)}
      {state === "failed" && <ImageOff size={22} className="text-muted" />}
    </>
  );
}
