import { fontkit } from "./fontkit";
import type { LoadedFont } from "./types";

/** Open-licence fonts (SIL OFL, from Google Fonts) with full Portuguese coverage. */
export const FONTS = [
  { id: "great-vibes", label: "Great Vibes (manuscrita)", file: "GreatVibes-Regular.ttf" },
  { id: "parisienne", label: "Parisienne (manuscrita)", file: "Parisienne-Regular.ttf" },
  { id: "prata", label: "Prata (serifa)", file: "Prata-Regular.ttf" },
  { id: "lato", label: "Lato", file: "Lato-Regular.ttf" },
  { id: "lato-bold", label: "Lato Bold", file: "Lato-Bold.ttf" },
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
