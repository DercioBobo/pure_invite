// Templates added by the team in the admin area (a PDF or an image each), kept in the
// `templates` table and the public `templates` storage bucket. Visitors read the published
// ones; only admins (public.admins) can add, change or remove them.
import type { TemplateCategory } from "./standardTemplates";
import { createClient } from "./supabase/client";
import type { Design } from "./types";

export interface RemoteTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  kind: Design["kind"];
  storagePath: string;
  thumbPath: string | null;
  widthPt: number;
  heightPt: number;
  published: boolean;
  sortOrder: number;
}

const BUCKET = "templates";
const EXT: Record<Design["kind"], string> = { pdf: "pdf", png: "png", jpg: "jpg" };
const MIME: Record<Design["kind"], string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg" };
const COLUMNS = "id, name, category, kind, storage_path, thumb_path, width_pt, height_pt, published, sort_order";

const db = () => createClient();

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "erro desconhecido"}`);
}

type Row = {
  id: string;
  name: string;
  category: string;
  kind: string;
  storage_path: string;
  thumb_path: string | null;
  width_pt: number;
  height_pt: number;
  published: boolean;
  sort_order: number;
};

const fromRow = (r: Row): RemoteTemplate => ({
  id: r.id,
  name: r.name,
  category: r.category as TemplateCategory,
  kind: r.kind as Design["kind"],
  storagePath: r.storage_path,
  thumbPath: r.thumb_path,
  widthPt: Number(r.width_pt),
  heightPt: Number(r.height_pt),
  published: r.published,
  sortOrder: r.sort_order,
});

/** Public address of a file in the bucket (no sign-in needed). */
export function templateFileUrl(path: string): string {
  return db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** The picture shown in the gallery: the uploaded thumbnail, or the image itself. */
export function templateThumbUrl(t: RemoteTemplate): string | null {
  if (t.thumbPath) return templateFileUrl(t.thumbPath);
  return t.kind === "pdf" ? null : templateFileUrl(t.storagePath);
}

/** Templates everyone can use. Admins also get drafts, so they can try them before publishing. */
export async function listTemplates(): Promise<RemoteTemplate[]> {
  const { data, error } = await db().from("templates").select(COLUMNS).order("sort_order").order("created_at");
  if (error) fail("Não foi possível ler os modelos", error);
  return (data ?? []).map(fromRow);
}

/** The template's file, ready to open as a design. */
export async function templateBytes(t: RemoteTemplate): Promise<Uint8Array> {
  const res = await fetch(templateFileUrl(t.storagePath), { cache: "force-cache" });
  if (!res.ok) throw new Error("Não foi possível descarregar o modelo.");
  return new Uint8Array(await res.arrayBuffer());
}

export async function isAdmin(): Promise<boolean> {
  const { data, error } = await db().rpc("is_admin");
  return !error && data === true;
}

// ---------------------------------------------------------------- admin

/** Uploads the file (and its thumbnail) and adds the template, as a draft. */
export async function addTemplate(
  design: Design,
  meta: { name: string; category: TemplateCategory; sortOrder: number },
  thumb: Blob | null,
): Promise<RemoteTemplate> {
  const supabase = db();
  const id = crypto.randomUUID();
  const storagePath = `${id}/design.${EXT[design.kind]}`;
  const up = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, new Blob([design.bytes.slice()], { type: MIME[design.kind] }), { contentType: MIME[design.kind] });
  if (up.error) fail("Não foi possível enviar o ficheiro", up.error);
  let thumbPath: string | null = null;
  if (thumb) {
    const t = await supabase.storage.from(BUCKET).upload(`${id}/thumb.png`, thumb, { contentType: "image/png" });
    if (!t.error) thumbPath = `${id}/thumb.png`;
  }
  const { data, error } = await supabase
    .from("templates")
    .insert({
      id,
      name: meta.name.trim().slice(0, 80),
      category: meta.category,
      kind: design.kind,
      storage_path: storagePath,
      thumb_path: thumbPath,
      width_pt: design.widthPt,
      height_pt: design.heightPt,
      sort_order: meta.sortOrder,
    })
    .select(COLUMNS)
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([storagePath, ...(thumbPath ? [thumbPath] : [])]);
    fail("Não foi possível guardar o modelo", error);
  }
  return fromRow(data);
}

export async function updateTemplate(
  id: string,
  change: Partial<{ name: string; category: TemplateCategory; published: boolean; sort_order: number }>,
): Promise<void> {
  const { error } = await db().from("templates").update(change).eq("id", id);
  if (error) fail("Não foi possível mudar o modelo", error);
}

export async function deleteTemplate(t: RemoteTemplate): Promise<void> {
  const supabase = db();
  const { error } = await supabase.from("templates").delete().eq("id", t.id);
  if (error) fail("Não foi possível apagar o modelo", error);
  await supabase.storage.from(BUCKET).remove([t.storagePath, ...(t.thumbPath ? [t.thumbPath] : [])]);
}
