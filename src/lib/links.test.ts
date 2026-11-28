import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import jsQR from "jsqr";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { FONTS } from "./fonts";
import { fontkit } from "./fontkit";
import { generatePdf, makeSamplePdf } from "./generate";
import { LINK_COLUMN, layoutQr, qrPath } from "./qr";
import { deriveToken, tokenHashHex } from "./tokens";
import { withFieldDefaults, type Design, type FontSet } from "./types";

const SECRET = "test-secret-0123456789abcdefghijklmnopqrstuvwxyz";

describe("personal link tokens", () => {
  const id = "6f1c2a1e-0000-4000-8000-000000000001";

  it("are 22 URL-safe characters and always the same for the same invite", () => {
    const t = deriveToken(SECRET, id, 1);
    expect(t).toMatch(/^[0-9A-Za-z]{22}$/);
    expect(deriveToken(SECRET, id, 1)).toBe(t);
  });

  it("change with the version, the invite and the secret", () => {
    const t = deriveToken(SECRET, id, 1);
    expect(deriveToken(SECRET, id, 2)).not.toBe(t);
    expect(deriveToken(SECRET, "6f1c2a1e-0000-4000-8000-000000000002", 1)).not.toBe(t);
    expect(deriveToken(`${SECRET}x`, id, 1)).not.toBe(t);
  });

  it("refuse to work without a proper secret", () => {
    expect(() => deriveToken("", id, 1)).toThrow();
    expect(() => deriveToken("short", id, 1)).toThrow();
  });

  it("store as the SHA-256 the database compares against", () => {
    const t = deriveToken(SECRET, id, 1);
    expect(tokenHashHex(t)).toBe(`\\x${createHash("sha256").update(t).digest("hex")}`);
  });
});

/** Paints the QR path (module units) into an RGBA image and decodes it with a real QR reader. */
function decodePath(path: string, size: number): string | null {
  const scale = 6;
  const px = size * scale;
  const img = new Uint8ClampedArray(px * px * 4).fill(255);
  for (const m of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let yy = y * scale; yy < (y + 1) * scale; yy++) {
      for (let xx = x * scale; xx < (x + w) * scale; xx++) {
        const i = (yy * px + xx) * 4;
        img[i] = img[i + 1] = img[i + 2] = 0;
      }
    }
  }
  return jsQR(img, px, px)?.data ?? null;
}

describe("QR codes", () => {
  const url = "https://pureinvites.vercel.app/r/3kTMd9aQx0ZpL7yV2nB4cE";

  it("decode back to the exact link", () => {
    const { size, path } = qrPath(url);
    expect(decodePath(path, size)).toBe(url);
  });

  it("are square, centred in the field's box, with a quiet zone", () => {
    const q = layoutQr(url, { x: 100, y: 200, w: 120, h: 80 });
    expect(q.size).toBe(80);
    expect(q.x).toBe(120);
    expect(q.y).toBe(200);
    const { size } = qrPath(url);
    expect(q.module * size).toBeCloseTo(80, 6);
    expect(qrPath(url).path.startsWith("M2 2")).toBe(true); // finder pattern starts after 2 quiet modules
  });
});

describe("links in the generated PDF", () => {
  const fonts: FontSet = {};
  for (const f of FONTS) {
    const bytes = new Uint8Array(readFileSync(`public/fonts/${f.file}`));
    fonts[f.id] = { id: f.id, bytes, font: fontkit.create(bytes) };
  }

  it("make the QR code and link text tappable, and skip QR codes without a link", async () => {
    const design: Design = { kind: "pdf", name: "s", bytes: await makeSamplePdf(fonts), pageIndex: 0, widthPt: 419.53, heightPt: 595.28 };
    const base = { x: 160, y: 450, w: 72, h: 72, fontId: "lato", maxSize: 12, minSize: 6, color: "#000000", align: "center" as const };
    const qr = withFieldDefaults({ ...base, id: "q", kind: "qr", label: "QR", text: "" });
    const linkText = withFieldDefaults({ ...base, id: "t", label: "Link", text: "", column: LINK_COLUMN, y: 380, w: 300, x: 60, h: 20 });
    const url = "https://pureinvites.vercel.app/r/abcdefghijklmnopqrstuv";

    const read = async (bytes: Uint8Array) => {
      const page = (await PDFDocument.load(bytes)).getPage(0);
      const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      return (annots?.asArray() ?? []).map((ref) => {
        const a = page.doc.context.lookup(ref, PDFDict);
        const action = a.lookup(PDFName.of("A"), PDFDict);
        return action.lookup(PDFName.of("URI"), PDFString).decodeText();
      });
    };

    const withLink = await generatePdf(design, [qr, linkText], fonts, { q: url, t: url });
    expect(await read(withLink)).toEqual([url, url]);

    const without = await generatePdf(design, [qr], fonts, { q: "" });
    expect(await read(without)).toEqual([]);
  });
});
