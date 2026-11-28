import { fontkit } from "./fontkit";
import type { LoadedFont } from "./types";

/** Open-licence fonts (SIL OFL, from Google Fonts) with full Portuguese coverage. */
export const FONTS = [
  { id: "great-vibes", label: "Great Vibes", kind: "Manuscrita", file: "GreatVibes-Regular.ttf", css: "PI Great Vibes" },
  { id: "parisienne", label: "Parisienne", kind: "Manuscrita", file: "Parisienne-Regular.ttf", css: "PI Parisienne" },
  { id: "prata", label: "Prata", kind: "Clássica", file: "Prata-Regular.ttf", css: "PI Prata" },
  { id: "lato", label: "Lato", kind: "Moderna", file: "Lato-Regular.ttf", css: "PI Lato" },
  { id: "lato-bold", label: "Lato Bold", kind: "Moderna", file: "Lato-Bold.ttf", css: "PI Lato Bold" },
] as const;

export const DEFAULT_FONT_ID = "great-vibes";

const cache = new Map<string, Promise<LoadedFont>>();

/** Browser only: fetches a font from /public/fonts once and parses it with fontkit. */
export function loadFont(id: string): Promise<LoadedFont> {
  let p = cache.get(id);
  if (!p) {
    const def = FONTS.find((f) => f.id === id);
    if (!def) return Promise.reject(new Error(`Unknown font: ${id}`));
    p = fetch(`/fonts/${def.file}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Could not load font ${def.file} (${r.status})`);
        return r.arrayBuffer();
      })
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        return { id, bytes, font: fontkit.create(bytes) };
      });
    cache.set(id, p);
  }
  return p;
}
