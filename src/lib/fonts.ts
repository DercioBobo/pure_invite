import { fontkit } from "./fontkit";
import type { LoadedFont } from "./types";

/** Open-licence fonts (SIL OFL, from Google Fonts) with full Portuguese coverage. */
export const FONTS = [
  { id: "great-vibes", label: "Great Vibes", kind: "Manuscrita", file: "GreatVibes-Regular.ttf", css: "PI Great Vibes" },
  { id: "parisienne", label: "Parisienne", kind: "Manuscrita", file: "Parisienne-Regular.ttf", css: "PI Parisienne" },
  { id: "allura", label: "Allura", kind: "Manuscrita", file: "Allura-Regular.ttf", css: "PI Allura" },
  { id: "alex-brush", label: "Alex Brush", kind: "Manuscrita", file: "AlexBrush-Regular.ttf", css: "PI Alex Brush" },
  { id: "pinyon-script", label: "Pinyon Script", kind: "Manuscrita", file: "PinyonScript-Regular.ttf", css: "PI Pinyon Script" },
  { id: "sacramento", label: "Sacramento", kind: "Manuscrita", file: "Sacramento-Regular.ttf", css: "PI Sacramento" },
  { id: "prata", label: "Prata", kind: "Clássica", file: "Prata-Regular.ttf", css: "PI Prata" },
  { id: "marcellus", label: "Marcellus", kind: "Clássica", file: "Marcellus-Regular.ttf", css: "PI Marcellus" },
  { id: "dm-serif", label: "DM Serif Display", kind: "Clássica", file: "DMSerifDisplay-Regular.ttf", css: "PI DM Serif Display" },
  { id: "abril-fatface", label: "Abril Fatface", kind: "Clássica", file: "AbrilFatface-Regular.ttf", css: "PI Abril Fatface" },
  { id: "lato", label: "Lato", kind: "Moderna", file: "Lato-Regular.ttf", css: "PI Lato" },
  { id: "lato-bold", label: "Lato Bold", kind: "Moderna", file: "Lato-Bold.ttf", css: "PI Lato Bold" },
  { id: "poppins-light", label: "Poppins Light", kind: "Moderna", file: "Poppins-Light.ttf", css: "PI Poppins Light" },
  { id: "poppins", label: "Poppins", kind: "Moderna", file: "Poppins-Regular.ttf", css: "PI Poppins" },
  { id: "poppins-semibold", label: "Poppins SemiBold", kind: "Moderna", file: "Poppins-SemiBold.ttf", css: "PI Poppins SemiBold" },
  { id: "pacifico", label: "Pacifico", kind: "Divertida", file: "Pacifico-Regular.ttf", css: "PI Pacifico" },
  { id: "amatic-sc", label: "Amatic SC", kind: "Divertida", file: "AmaticSC-Bold.ttf", css: "PI Amatic SC" },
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
