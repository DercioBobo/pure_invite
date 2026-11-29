// Pictures placed on the invitation (a logo, a monogram, a photo). Browser only.

/** Longest side kept, in pixels: sharp at about 10 cm on paper, small enough to save and sync quickly. */
const MAX_SIDE = 1600;
/** Data URLs above this are refused (about 1.5 MB of picture). */
const MAX_DATA_URL = 2_000_000;

export interface PlacedImage {
  /** PNG or JPEG data URL (the two formats a PDF can carry). */
  dataUrl: string;
  /** Width / height. */
  ratio: number;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Esse ficheiro não é uma imagem que o navegador consiga abrir. Use PNG ou JPG."));
    img.src = src;
  });
}

/** Has any pixel that is not fully opaque (so it must stay PNG to keep the transparency). */
function hasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/**
 * Reads a PNG, JPG or WebP. Small PNG/JPG files are kept as they are; anything larger
 * is scaled down, keeping transparency (PNG) or as a high-quality JPEG.
 */
export async function readPlacedImage(file: File): Promise<PlacedImage> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error("Use uma imagem PNG ou JPG.");
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const ratio = img.naturalWidth / img.naturalHeight;
  if (!(ratio > 0)) throw new Error("Essa imagem está vazia.");

  const keep = /^image\/(png|jpe?g)$/.test(file.type) && Math.max(img.naturalWidth, img.naturalHeight) <= MAX_SIDE && original.length <= MAX_DATA_URL;
  if (keep) return { dataUrl: original.replace(/^data:image\/jpg/, "data:image/jpeg"), ratio };

  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = hasTransparency(ctx, w, h) ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.9);
  if (dataUrl.length > MAX_DATA_URL) throw new Error("A imagem é grande demais. Use uma versão mais pequena (até 1600 px).");
  return { dataUrl, ratio };
}

/** Where a picture of this ratio sits inside its box (centred, whole picture visible). */
export function containIn(box: { x: number; y: number; w: number; h: number }, ratio: number) {
  const r = ratio > 0 ? ratio : 1;
  const w = Math.min(box.w, box.h * r);
  const h = w / r;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
