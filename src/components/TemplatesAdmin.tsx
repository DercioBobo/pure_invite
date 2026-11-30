"use client";

import { ArrowDown, ArrowUp, Eye, EyeOff, FileUp, LoaderCircle, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { designFromBytes, designThumbnail } from "@/lib/design";
import {
  addTemplate,
  deleteTemplate,
  isAdmin,
  listTemplates,
  templateThumbUrl,
  updateTemplate,
  type RemoteTemplate,
} from "@/lib/remoteTemplates";
import { CATEGORIES, CATEGORY_LABEL, STANDARD_TEMPLATES, type TemplateCategory } from "@/lib/standardTemplates";
import { createClient } from "@/lib/supabase/client";
import type { Design } from "@/lib/types";
import { Shell } from "./Dashboard";
import Modal from "./Modal";
import { ui } from "./ui";

const MAX_BYTES = 20 * 1024 * 1024;
const nameFromFile = (file: string) => file.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim().slice(0, 80);

function CategorySelect({ value, onChange, id }: { value: TemplateCategory; onChange: (c: TemplateCategory) => void; id: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as TemplateCategory)} className={ui.input}>
      {CATEGORIES.map((c) => (
        <option key={c} value={c}>
          {CATEGORY_LABEL[c]}
        </option>
      ))}
    </select>
  );
}

/** Admin area: the templates everyone can start from, besides the standard ones. */
export default function TemplatesAdmin() {
  const [state, setState] = useState<"loading" | "signed-out" | "not-admin" | "ready">("loading");
  const [templates, setTemplates] = useState<RemoteTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<RemoteTemplate | null>(null);
  const [removing, setRemoving] = useState<RemoteTemplate | null>(null);

  const reload = useCallback(async () => {
    try {
      setTemplates(await listTemplates());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await createClient().auth.getSession();
      if (cancelled) return;
      if (!data.session) return setState("signed-out");
      if (!(await isAdmin())) return !cancelled && setState("not-admin");
      await reload();
      if (!cancelled) setState("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (state === "loading") {
    return (
      <Shell title="Modelos">
        <p className="flex items-center justify-center gap-2 py-32 text-muted">
          <LoaderCircle size={18} className="animate-spin" /> A carregar…
        </p>
      </Shell>
    );
  }
  if (state !== "ready") {
    return (
      <Shell title="Modelos">
        <div className="mx-auto mt-24 max-w-sm rounded-3xl bg-paper p-8 text-center shadow-paper" data-admin-denied>
          <h1 className="font-display text-[28px] font-semibold">{state === "signed-out" ? "Entre para continuar" : "Área da equipa"}</h1>
          <p className={`${ui.hint} mt-2`}>
            {state === "signed-out" ? "A gestão de modelos é só para administradores." : "Esta conta não tem acesso à administração."}
          </p>
          <Link href={state === "signed-out" ? "/entrar" : "/criar"} className={`${ui.primary} mt-6`}>
            {state === "signed-out" ? "Entrar" : "Voltar ao editor"}
          </Link>
        </div>
      </Shell>
    );
  }

  const published = templates.filter((t) => t.published).length;
  const nextOrder = (templates.at(-1)?.sortOrder ?? -1) + 1;
  const move = (i: number, d: -1 | 1) =>
    act(() =>
      Promise.all([updateTemplate(templates[i].id, { sort_order: i + d }), updateTemplate(templates[i + d].id, { sort_order: i })]),
    );

  return (
    <Shell title="Administração">
      <div className="mx-auto w-full max-w-3xl px-6 py-10">
        <h1 className="font-display text-[40px] font-semibold leading-tight">Modelos</h1>
        <p className="mt-1 text-sm text-muted">
          {STANDARD_TEMPLATES.length} modelos padrão e {templates.length} {templates.length === 1 ? "acrescentado" : "acrescentados"} ({published}{" "}
          {published === 1 ? "publicado" : "publicados"}). Só os publicados aparecem a quem cria um convite.
        </p>

        <section className="mt-8 rounded-3xl bg-paper p-6 shadow-paper">
          <p className="font-display text-[22px] font-semibold">Juntar um modelo</p>
          <UploadForm key={templates.length} onAdd={(d, meta, thumb, publish) =>
            act(async () => {
              const t = await addTemplate(d, { ...meta, sortOrder: nextOrder }, thumb);
              if (publish) await updateTemplate(t.id, { published: true });
            })
          } />
        </section>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {templates.length > 0 && (
          <ul className="mt-6 space-y-3">
            {templates.map((t, i) => {
              const thumb = templateThumbUrl(t);
              return (
                <li key={t.id} className="flex items-center gap-4 rounded-2xl bg-paper p-3 shadow-sm" data-admin-template={t.name}>
                  <span className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-hairline bg-white">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element -- files from the public bucket
                      <img src={thumb} alt="" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span className="text-[11px] uppercase text-muted">{t.kind}</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.name}</span>
                    <span className="block text-xs text-muted">
                      {CATEGORY_LABEL[t.category]} · {t.kind === "pdf" ? "PDF" : "Imagem"}
                    </span>
                    <span
                      data-admin-template-status
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        t.published ? "bg-emerald-100 text-emerald-800" : "bg-linen text-muted"
                      }`}
                    >
                      {t.published ? "Publicado" : "Rascunho"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center">
                    <button
                      onClick={() => act(() => updateTemplate(t.id, { published: !t.published }))}
                      className={`${ui.ghost} px-2.5`}
                      aria-label={`${t.published ? "Esconder" : "Publicar"} ${t.name}`}
                    >
                      {t.published ? <EyeOff size={15} /> : <Eye size={15} />}
                      <span className="hidden sm:inline">{t.published ? "Esconder" : "Publicar"}</span>
                    </button>
                    <button onClick={() => move(i, -1)} disabled={i === 0} className={ui.icon} aria-label={`Subir ${t.name}`}>
                      <ArrowUp size={16} />
                    </button>
                    <button onClick={() => move(i, 1)} disabled={i === templates.length - 1} className={ui.icon} aria-label={`Descer ${t.name}`}>
                      <ArrowDown size={16} />
                    </button>
                    <button onClick={() => setEditing(t)} className={ui.icon} aria-label={`Mudar ${t.name}`}>
                      <Pencil size={16} />
                    </button>
                    <button onClick={() => setRemoving(t)} className={ui.icon} aria-label={`Apagar ${t.name}`}>
                      <Trash2 size={16} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        <section className="mt-10">
          <p className="text-sm font-semibold text-ink/80">Modelos padrão</p>
          <p className={`${ui.hint} mt-1`}>Fazem parte da aplicação e aparecem sempre antes dos acrescentados.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {STANDARD_TEMPLATES.map((t) => (
              <li key={t.id} className="rounded-full bg-paper px-3 py-1 text-sm shadow-sm">
                {t.name} <span className="text-muted">· {CATEGORY_LABEL[t.category]}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {editing && (
        <EditDialog
          template={editing}
          onClose={() => setEditing(null)}
          onSave={(change) => act(() => updateTemplate(editing.id, change)).then(() => setEditing(null))}
        />
      )}
      {removing && (
        <Modal
          title={`Apagar «${removing.name}»?`}
          description="Deixa de aparecer a quem cria convites. Os convites já feitos com ele não mudam."
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button onClick={() => setRemoving(null)} className={ui.ghost}>
                Cancelar
              </button>
              <button
                onClick={() => act(() => deleteTemplate(removing)).then(() => setRemoving(null))}
                className={`${ui.primary} bg-danger hover:bg-danger`}
              >
                Apagar
              </button>
            </>
          }
        >
          {null}
        </Modal>
      )}
    </Shell>
  );
}

function UploadForm({
  onAdd,
}: {
  onAdd: (d: Design, meta: { name: string; category: TemplateCategory }, thumb: Blob | null, publish: boolean) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [design, setDesign] = useState<Design | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<TemplateCategory>("casamento");
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thumbRef = useRef<Blob | null>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      if (file.size > MAX_BYTES) throw new Error("O ficheiro tem mais de 20 MB.");
      const d = await designFromBytes(new Uint8Array(await file.arrayBuffer()), file.name);
      const thumb = await designThumbnail(d);
      thumbRef.current = thumb;
      setDesign(d);
      setPreview(thumb ? URL.createObjectURL(thumb) : null);
      if (!name) setName(nameFromFile(file.name));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!design) return setError("Escolha um ficheiro PDF, PNG ou JPG.");
    if (!name.trim()) return setError("Dê um nome ao modelo.");
    setBusy(true);
    await onAdd(design, { name, category }, thumbRef.current, publish);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-[140px_1fr]">
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-ink/15 bg-white p-2 text-center text-xs text-muted hover:border-wine/50"
        aria-label="Escolher ficheiro do modelo"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local preview
          <img src={preview} alt="" className="max-h-full max-w-full object-contain shadow-sm" data-upload-preview />
        ) : (
          <span className="flex flex-col items-center gap-2">
            <FileUp size={22} /> PDF, PNG ou JPG
          </span>
        )}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,image/png,image/jpeg"
        className="hidden"
        data-template-file
        onChange={(e) => void choose(e.target.files?.[0])}
      />
      <div className="space-y-3">
        <div>
          <label htmlFor="tpl-name" className={ui.label}>
            Nome
          </label>
          <input id="tpl-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${ui.input} mt-1`} placeholder="Ex.: Floral rosa" />
        </div>
        <div>
          <label htmlFor="tpl-category" className={ui.label}>
            Tipo de evento
          </label>
          <div className="mt-1">
            <CategorySelect id="tpl-category" value={category} onChange={setCategory} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="accent-wine" />
          Publicar já (senão fica como rascunho)
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button type="submit" disabled={busy} className={ui.primary}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : null} Juntar modelo
          </button>
        </div>
      </div>
    </form>
  );
}

function EditDialog({
  template,
  onClose,
  onSave,
}: {
  template: RemoteTemplate;
  onClose: () => void;
  onSave: (change: { name: string; category: TemplateCategory }) => void;
}) {
  const [name, setName] = useState(template.name);
  const [category, setCategory] = useState(template.category);
  return (
    <Modal
      title="Mudar modelo"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className={ui.ghost}>
            Cancelar
          </button>
          <button onClick={() => name.trim() && onSave({ name: name.trim(), category })} disabled={!name.trim()} className={ui.primary}>
            Guardar
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="tpl-edit-name" className={ui.label}>
            Nome
          </label>
          <input id="tpl-edit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${ui.input} mt-1`} />
        </div>
        <div>
          <label htmlFor="tpl-edit-category" className={ui.label}>
            Tipo de evento
          </label>
          <div className="mt-1">
            <CategorySelect id="tpl-edit-category" value={category} onChange={setCategory} />
          </div>
        </div>
      </div>
    </Modal>
  );
}
