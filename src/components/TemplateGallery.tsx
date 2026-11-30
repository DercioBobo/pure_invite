"use client";

import { useEffect, useRef, useState } from "react";
import { designFromBytes, designFromPdfBytes, renderDesign } from "@/lib/design";
import { generatePdf } from "@/lib/generate";
import { listTemplates, templateBytes, templateThumbUrl, type RemoteTemplate } from "@/lib/remoteTemplates";
import { CATEGORIES, CATEGORY_LABEL, STANDARD_TEMPLATES, templateFields, type StandardTemplate, type TemplateCategory, type TemplateEvent } from "@/lib/standardTemplates";
import { withFieldDefaults, type Design, type Field, type FontSet } from "@/lib/types";

type Entry =
  | { source: "standard"; key: string; name: string; category: TemplateCategory; t: StandardTemplate }
  | { source: "remote"; key: string; name: string; category: TemplateCategory; t: RemoteTemplate };

// Built once per visit: the same bytes feed the thumbnail and the editor.
const standardBytes = new Map<string, Promise<Uint8Array>>();
function buildStandard(t: StandardTemplate) {
  let p = standardBytes.get(t.id);
  if (!p) {
    p = t.background();
    standardBytes.set(t.id, p);
    p.catch(() => standardBytes.delete(t.id));
  }
  return p;
}

const remoteBytes = new Map<string, Promise<Uint8Array>>();
function fetchRemote(t: RemoteTemplate) {
  let p = remoteBytes.get(t.id);
  if (!p) {
    p = templateBytes(t);
    remoteBytes.set(t.id, p);
    p.catch(() => remoteBytes.delete(t.id));
  }
  return p;
}

type Opened = { design: Design & { pageCount: number }; texts?: Omit<Field, "id">[] };

/** Opens an entry for the editor: the background, and a standard template's texts as elements. */
async function openEntry(e: Entry, event?: TemplateEvent | null): Promise<Opened> {
  if (e.source === "standard") {
    return { design: await designFromPdfBytes(await buildStandard(e.t), `${e.name}.pdf`), texts: templateFields(e.t, event) };
  }
  return { design: await designFromBytes(await fetchRemote(e.t), `${e.name}.${e.t.kind}`) };
}

/** What the thumbnail shows: a standard template with its texts drawn on, as it opens in the editor. */
const previews = new Map<string, Promise<Design>>();
function preview(e: Entry, fonts: FontSet, event: TemplateEvent | null | undefined, eventKey: string): Promise<Design> {
  const key = `${e.key}|${eventKey}`;
  let p = previews.get(key);
  if (!p) {
    p = openEntry(e, event).then(async ({ design, texts }) => {
      if (!texts) return design;
      const fields = texts.map((t, i) => withFieldDefaults({ ...t, id: `t${i}` }));
      return designFromPdfBytes(await generatePdf(design, fields, fonts), design.name);
    });
    previews.set(key, p);
    p.catch(() => previews.delete(key));
  }
  return p;
}

/** Draws the first page of a template small. Keyed by the template, so it draws once. */
function Thumb({ id, load }: { id: string; load: () => Promise<Design> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const loadRef = useRef(load);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const el = ref.current;
    if (!el) return;
    loadRef.current()
      // Long side about 260 CSS pixels; CSS max sizes then fit it in the card, keeping its shape.
      .then((d) => (live ? renderDesign(d, el, 260 / Math.max(d.widthPt, d.heightPt)) : undefined))
      .then(() => {
        if (!live || !el) return;
        const dpr = window.devicePixelRatio || 1;
        el.style.width = `${el.width / dpr}px`;
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id]);
  return failed ? (
    <span className="text-xs text-muted">Sem pré-visualização</span>
  ) : (
    <canvas ref={ref} className="h-auto max-h-full max-w-full shadow-sm" aria-hidden />
  );
}

export default function TemplateGallery({
  fonts,
  fontsReady,
  onPick,
  compact = false,
  initialCategory,
  event,
}: {
  fonts: FontSet;
  fontsReady: boolean;
  /** The design, and a standard template's texts as elements. */
  onPick: (design: Design & { pageCount: number }, texts?: Omit<Field, "id">[]) => void;
  /** Inside a dialog: smaller cards. */
  compact?: boolean;
  /** The kind of event: its templates are shown first (the chips still show the others). */
  initialCategory?: TemplateCategory | "all";
  /** The event's date and place: the templates show them in place of their sample texts. */
  event?: TemplateEvent | null;
}) {
  const eventKey = event ? JSON.stringify([event.startsAt ?? null, event.venueName ?? null, event.address ?? null]) : "";
  const [remote, setRemote] = useState<RemoteTemplate[]>([]);
  const [picked, setCategory] = useState<TemplateCategory | "all" | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // Without Supabase (offline, or not configured) the standard templates are enough.
    listTemplates()
      .then((list) => live && setRemote(list.filter((t) => t.published)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const entries: Entry[] = [
    ...STANDARD_TEMPLATES.map((t) => ({ source: "standard" as const, key: `s:${t.id}`, name: t.name, category: t.category, t })),
    ...remote.map((t) => ({ source: "remote" as const, key: `r:${t.id}`, name: t.name, category: t.category, t })),
  ];
  const used = CATEGORIES.filter((c) => entries.some((e) => e.category === c));
  const wanted = picked ?? initialCategory ?? "all";
  const category = wanted === "all" || used.includes(wanted) ? wanted : "all";
  const shown = entries.filter((e) => category === "all" || e.category === category);

  async function pick(e: Entry) {
    setError(null);
    setOpening(e.key);
    try {
      const { design, texts } = await openEntry(e, event);
      onPick(design, texts);
    } catch (err) {
      setError((err as Error).message || "Não foi possível abrir o modelo.");
    } finally {
      setOpening(null);
    }
  }

  return (
    <div className="w-full" data-template-gallery>
      {used.length > 1 && (
        <div className="mb-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Tipo de evento">
          {(["all", ...used] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={`rounded-full px-3 py-1 text-[13px] font-medium transition-colors ${
                category === c ? "bg-ink text-white" : "bg-linen/70 text-muted hover:text-ink"
              }`}
            >
              {c === "all" ? "Todos" : CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      <ul className={`grid gap-3 ${compact ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-4"}`}>
        {shown.map((e) => {
          const thumb = e.source === "remote" ? templateThumbUrl(e.t) : null;
          return (
            <li key={e.key}>
              <button
                type="button"
                onClick={() => pick(e)}
                disabled={!fontsReady || opening !== null}
                data-template={e.name}
                aria-label={`Usar o modelo ${e.name}`}
                className="group block w-full text-left disabled:cursor-wait"
              >
                <span className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border border-hairline bg-white p-2 shadow-sm transition-all group-hover:-translate-y-0.5 group-hover:border-wine/40 group-hover:shadow-md">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- files from the public bucket, any size
                    <img src={thumb} alt="" className="max-h-full max-w-full object-contain shadow-sm" loading="lazy" />
                  ) : fontsReady ? (
                    <Thumb key={`${e.key}|${eventKey}`} id={e.key} load={() => preview(e, fonts, event, eventKey)} />
                  ) : null}
                </span>
                <span className="mt-1.5 block truncate text-[13px] font-medium text-ink">
                  {opening === e.key ? "A abrir…" : e.name}
                </span>
                <span className="block text-xs text-muted">{CATEGORY_LABEL[e.category]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
