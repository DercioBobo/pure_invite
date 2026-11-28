import * as fontkitNs from "@pdf-lib/fontkit";
import type { Font } from "@pdf-lib/fontkit";

// @pdf-lib/fontkit ships a default export at runtime but its types only declare
// named exports. This wrapper gives the rest of the app one typed instance, and
// the same instance is handed to pdf-lib so preview and PDF share one engine.
type Fontkit = { create(buffer: Uint8Array): Font };

const ns = fontkitNs as unknown as Fontkit & { default?: Fontkit };
export const fontkit: Fontkit = ns.default ?? ns;
