// Runs batch generation off the main thread so the page never freezes.
import { fontkit } from "@/lib/fontkit";
import { generateBatch, type BatchOptions } from "@/lib/generate";
import type { Design, Field, FontSet } from "@/lib/types";

export interface GenerateRequest {
  design: Design;
  fields: Field[];
  fontBytes: Record<string, Uint8Array>;
  rows: Record<string, string>[];
  options: BatchOptions;
}

export type GenerateMessage =
  | { type: "progress"; done: number; total: number }
  | { type: "done"; bytes: Uint8Array; fileName: string; mime: string }
  | { type: "error"; message: string };

const ctx = self as unknown as {
  postMessage(message: GenerateMessage, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<GenerateRequest>) => void) | null;
};

ctx.onmessage = async (e) => {
  const { design, fields, fontBytes, rows, options } = e.data;
  try {
    const fonts: FontSet = {};
    for (const [id, bytes] of Object.entries(fontBytes)) fonts[id] = { id, bytes, font: fontkit.create(bytes) };

    let last = 0;
    const result = await generateBatch(design, fields, fonts, rows, options, (done, total) => {
      const now = Date.now();
      if (done === total || now - last > 100) {
        last = now;
        ctx.postMessage({ type: "progress", done, total });
      }
    });
    ctx.postMessage({ type: "done", ...result }, [result.bytes.buffer as ArrayBuffer]);
  } catch (err) {
    ctx.postMessage({ type: "error", message: (err as Error).message || "Falha ao gerar os convites." });
  }
};
