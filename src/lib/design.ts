// Browser-only helpers: reading uploaded designs and drawing them on a canvas.
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { Design } from "./types";

const MAX_BYTES = 20 * 1024 * 1024;
/** Long side of A5 in points. Images are wrapped into a page this size. */
const A5_LONG_PT = 595.28;

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

function getPdfjs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    // Copied from node_modules into /public by the predev/prebuild script.
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    return pdfjs;
  });
  return pdfjsPromise;
}

const docCache = new WeakMap<Uint8Array, Promise<PDFDocumentProxy>>();
function getDoc(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  let p = docCache.get(bytes);
  if (!p) {
    // pdf.js takes ownership of the buffer it is given, so hand it a copy.
    p = getPdfjs().then((pdfjs) => pdfjs.getDocument({ data: bytes.slice() }).promise);
    docCache.set(bytes, p);
  }
  return p;
}

const bitmapCache = new WeakMap<Uint8Array, Promise<ImageBitmap>>();
function getBitmap(bytes: Uint8Array): Promise<ImageBitmap> {
  let p = bitmapCache.get(bytes);
  if (!p) {
    p = createImageBitmap(new Blob([bytes.slice()]));
    bitmapCache.set(bytes, p);
  }
  return p;
}

function sniff(bytes: Uint8Array): Design["kind"] | null {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf"; // %PDF
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  return null;
}

export async function designFromPdfBytes(bytes: Uint8Array, name: string): Promise<Design & { pageCount: number }> {
  const doc = await getDoc(bytes);
  const page = await doc.getPage(1);
  if (page.rotate % 360 !== 0) {
    throw new Error("Este PDF tem a página rodada. Exporte-o de novo sem rotação.");
  }
  const [x0, y0, x1, y1] = page.view;
  return { kind: "pdf", name, bytes, pageIndex: 0, widthPt: x1 - x0, heightPt: y1 - y0, pageCount: doc.numPages };
}

/** Reads an uploaded file, checks it by its first bytes (not the extension) and measures it. */
export async function loadDesign(file: File): Promise<Design & { pageCount: number }> {
  if (file.size > MAX_BYTES) throw new Error("O ficheiro tem mais de 20 MB.");
  return designFromBytes(new Uint8Array(await file.arrayBuffer()), file.name);
}

/** A PDF, PNG or JPG already in memory (a template, say), checked by its first bytes. */
export async function designFromBytes(bytes: Uint8Array, name: string): Promise<Design & { pageCount: number }> {
  const kind = sniff(bytes);
  if (!kind) throw new Error("Formato não suportado. Use PDF, PNG ou JPG.");

  if (kind === "pdf") return designFromPdfBytes(bytes, name);

  const bmp = await getBitmap(bytes);
  const ratio = bmp.width / bmp.height;
  const widthPt = ratio >= 1 ? A5_LONG_PT : A5_LONG_PT * ratio;
  const heightPt = ratio >= 1 ? A5_LONG_PT / ratio : A5_LONG_PT;
  return { kind, name, bytes, pageIndex: 0, widthPt, heightPt, pageCount: 1 };
}

/** A small PNG of the design, for galleries. */
export async function designThumbnail(design: Design, widthPx = 360): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  // renderDesign scales by the screen's pixel ratio; undo it so the file has the size asked for.
  await renderDesign(design, canvas, widthPx / design.widthPt / (window.devicePixelRatio || 1));
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

const tasks = new WeakMap<HTMLCanvasElement, RenderTask>();

/** Draws page `pageIndex` of a PDF onto the canvas at `pxPerPt` CSS pixels per point. */
export async function renderPdf(bytes: Uint8Array, pageIndex: number, canvas: HTMLCanvasElement, pxPerPt: number) {
  const doc = await getDoc(bytes);
  const page = await doc.getPage(pageIndex + 1);
  const dpr = window.devicePixelRatio || 1;
  const viewport = page.getViewport({ scale: pxPerPt * dpr });

  tasks.get(canvas)?.cancel();
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const task = page.render({ canvas, viewport });
  tasks.set(canvas, task);
  try {
    await task.promise;
  } catch (e) {
    if ((e as Error)?.name === "RenderingCancelledException") return;
    throw e;
  }
}

export async function renderDesign(design: Design, canvas: HTMLCanvasElement, pxPerPt: number) {
  if (design.kind === "pdf") return renderPdf(design.bytes, design.pageIndex, canvas, pxPerPt);
  const bmp = await getBitmap(design.bytes);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(design.widthPt * pxPerPt * dpr);
  canvas.height = Math.round(design.heightPt * pxPerPt * dpr);
  canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
}
