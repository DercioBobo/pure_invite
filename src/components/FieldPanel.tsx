"use client";

import { isLink, mapUrl } from "@/lib/maps";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ImageUp, MapPin, Trash2 } from "lucide-react";
import { IconGlyph } from "./IconGlyph";
import { fieldIcon, ICON_CHOICES, iconModeOf, type IconMode, type IconPos } from "@/lib/icons";
import { useRef, useState, type ReactNode } from "react";
import { customUrl, fieldShows, ownText } from "@/lib/guests";
import { waMessage, waNumber, waUrl } from "@/lib/whatsapp";
import { readPlacedImage } from "@/lib/image";
import { FONTS } from "@/lib/fonts";
import { PT_PER_MM, type TextLayout } from "@/lib/layout";
import { LINK_COLUMN, LINK_COLUMN_LABEL, MIN_QR_PT } from "@/lib/qr";
import type { Align, Field, Fit, VAlign } from "@/lib/types";
import { GroupTitle, Segmented, ui } from "./ui";

export const MIN_BOX = 12; // pt
export const toMm = (pt: number) => Math.round((pt / PT_PER_MM) * 10) / 10;

/** Ink colours that suit printed invitations. */
const SWATCHES: [string, string][] = [
  ["#1c1917", "Preto"],
  ["#3b2f2f", "Castanho-escuro"],
  ["#7b2142", "Bordeaux"],
  ["#a8834a", "Dourado"],
  ["#4d5b3a", "Verde-oliva"],
  ["#1e2a44", "Azul-noite"],
  ["#ffffff", "Branco"],
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-hairline px-5 py-5 first:border-t-0">
      <GroupTitle>{title}</GroupTitle>
      {children}
    </section>
  );
}

/**
 * Which folding sections are open. Kept outside the component so the same sections stay open
 * when another element is selected, or the panel closes and opens again.
 */
let openSections = new Set<string>();

function useSections() {
  const [open, setOpen] = useState(openSections);
  const toggle = (title: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      openSections = next;
      return next;
    });
  return { isOpen: (title: string) => open.has(title), toggle };
}

/** A group that folds away; while closed, `summary` shows its current value next to the title. */
function Section({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-hairline first:border-t-0" data-section={title}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-linen/40"
      >
        <span className="text-[13px] font-semibold text-ink">{title}</span>
        {!open && summary && <span className="ml-auto flex min-w-0 items-center gap-1.5 truncate text-[12px] text-muted">{summary}</span>}
        <ChevronDown size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""} ${!open && summary ? "" : "ml-auto"}`} />
      </button>
      {open && <div className="space-y-3 px-5 pb-5">{children}</div>}
    </section>
  );
}

const ALIGN_LABEL: Record<Align, string> = { left: "À esquerda", center: "Ao centro", right: "À direita" };

const colourSummary = (c: string) => (
  <>
    <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10" style={{ background: c }} />
    {SWATCHES.find(([s]) => s === c.toLowerCase())?.[1] ?? c}
  </>
);

function NumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className={ui.label}>
      {label}
      <span className="relative mt-1.5 block">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!Number.isNaN(v)) onChange(Math.min(max ?? Infinity, Math.max(min, v)));
          }}
          className={`${ui.input} ${suffix ? "pr-9" : ""}`}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{suffix}</span>}
      </span>
    </label>
  );
}

function ColourPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        {SWATCHES.map(([c, name]) => (
          <button
            key={c}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={value.toLowerCase() === c}
            onClick={() => onChange(c)}
            className={`h-8 w-8 rounded-full border transition-transform hover:scale-105 ${
              value.toLowerCase() === c ? "ring-2 ring-wine ring-offset-2 ring-offset-paper" : ""
            } ${c === "#ffffff" ? "border-hairline" : "border-black/10"}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <label className="flex items-center gap-2">
        <span className="sr-only">Cor personalizada</span>
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-10 cursor-pointer rounded-lg border border-hairline bg-white p-1"
        />
        <input
          aria-label="Cor"
          value={value}
          onChange={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange(e.target.value)}
          className={`${ui.input} font-mono text-[13px]`}
        />
      </label>
    </div>
  );
}

function FontPicker({ value, sample, onChange }: { value: string; sample: string; onChange: (id: string) => void }) {
  const text = sample.trim().slice(0, 18) || "Maria";
  const kinds = [...new Set(FONTS.map((f) => f.kind))];
  return (
    <div role="radiogroup" aria-label="Tipo de letra" className="max-h-[340px] space-y-3 overflow-y-auto overscroll-contain rounded-xl pr-1">
      {kinds.map((kind) => (
        <div key={kind} className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{kind}</p>
          {FONTS.filter((f) => f.kind === kind).map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={value === f.id}
              aria-label={f.label}
              onClick={() => onChange(f.id)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-1.5 text-left transition-colors ${
                value === f.id ? "border-wine bg-wine-soft" : "border-hairline bg-white hover:border-ink/20"
              }`}
            >
              <span className="truncate text-[19px] leading-tight text-ink" style={{ fontFamily: `"${f.css}"` }}>
                {text}
              </span>
              <span className="shrink-0 text-[11px] text-muted">{f.label}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Settings of the selected field. Common settings first; precise ones under "Mais opções". */
export default function FieldPanel({
  field,
  layout,
  columns,
  rows,
  sample,
  onChange,
  onDelete,
  eventMap = "",
}: {
  field: Field;
  layout?: TextLayout;
  /** Guest-list columns, or null when no list is loaded. */
  columns: string[] | null;
  /** The guests (to suggest values and count the invites an element appears on). */
  rows?: Record<string, string>[] | null;
  /** What the field currently shows (to preview fonts with real text). */
  sample: string;
  onChange: (patch: Partial<Field>) => void;
  onDelete: () => void;
  /** The venue from the account event's settings ("" when there is none). */
  eventMap?: string;
}) {
  const { isOpen, toggle } = useSections();
  const more = isOpen("Mais opções");
  const section = (title: string) => ({ title, open: isOpen(title), onToggle: () => toggle(title) });

  const mmInput = (key: "x" | "y" | "w" | "h", label: string) => (
    <NumberInput
      label={label}
      value={toMm(field[key])}
      min={key === "w" || key === "h" ? toMm(MIN_BOX) : 0}
      step={0.5}
      onChange={(v) => onChange({ [key]: v * PT_PER_MM })}
    />
  );

  const moreToggle = (
    <button
      type="button"
      onClick={() => toggle("Mais opções")}
      aria-expanded={more}
      className="flex w-full items-center justify-between border-t border-hairline px-5 py-4 text-[13px] font-semibold text-ink hover:bg-linen/40"
    >
      Mais opções
      <ChevronDown size={16} className={`text-muted transition-transform ${more ? "rotate-180" : ""}`} />
    </button>
  );

  const deleteButton = (
    <div className="border-t border-hairline px-5 py-4">
      <button onClick={onDelete} className={`${ui.ghost} w-full text-danger hover:bg-danger/5 hover:text-danger`}>
        <Trash2 size={16} /> Apagar campo
      </button>
    </div>
  );

  const visibility = <Visibility field={field} columns={columns} rows={rows ?? null} onChange={onChange} section={section("Mostrar em")} />;

  if (field.kind === "qr") {
    const tooSmall = Math.min(field.w, field.h) < MIN_QR_PT;
    return (
      <div>
        <Group title="QR code">
          <p className={ui.hint}>
            Cada convite recebe um código diferente, que abre a página pessoal do convidado. No PDF, tocar no código também abre o link.
          </p>
          <NumberInput
            label="Tamanho"
            suffix="mm"
            value={toMm(Math.min(field.w, field.h))}
            min={toMm(MIN_BOX)}
            onChange={(v) => onChange({ w: v * PT_PER_MM, h: v * PT_PER_MM })}
          />
          {tooSmall && <p className="text-[13px] text-danger">Abaixo de 2 cm alguns telemóveis podem não o ler.</p>}
        </Group>
        <Section {...section("Cor")} summary={colourSummary(field.color)}>
          <ColourPicker value={field.color} onChange={(color) => onChange({ color })} />
          <label className="flex items-center gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={field.qrBackground}
              onChange={(e) => onChange({ qrBackground: e.target.checked })}
              className="h-4 w-4 accent-wine"
            />
            Fundo branco
          </label>
          <p className={ui.hint}>Use cores escuras. Em designs escuros, mantenha o fundo branco.</p>
        </Section>
        {visibility}
        {moreToggle}
        {more && (
          <div className="space-y-3 px-5 pb-5">
            <div className="grid grid-cols-2 gap-2">
              {mmInput("x", "X (mm)")}
              {mmInput("y", "Y (mm)")}
            </div>
          </div>
        )}
        {deleteButton}
      </div>
    );
  }

  if (field.kind === "image")
    return <ImagePanel field={field} onChange={onChange} moreToggle={moreToggle} more={more} mmInput={mmInput} deleteButton={deleteButton} visibility={visibility} />;

  const isVenue = field.map !== undefined;
  const own = ownText(field);
  const mapped = !!(columns && field.column && !own);
  const usedSize = layout && layout.lines.length > 0 ? layout.size : null;
  const font = FONTS.find((f) => f.id === field.fontId);

  return (
    <div>
      <Group title="Texto">
        {field.link && (
          <p className="rounded-xl bg-wine-soft/60 px-3 py-2 text-[13px] text-ink/80">
            O link pessoal de cada convidado fica por trás deste texto. No PDF, tocar nele abre a página do convidado.
          </p>
        )}
        {columns && !own && (
          <label className={ui.label}>
            O que escrever
            <select
              value={field.column ?? ""}
              onChange={(e) => onChange({ column: e.target.value || null, ...(e.target.value ? { fixed: undefined } : {}) })}
              className={`${ui.input} mt-1.5`}
            >
              <option value="">Texto igual em todos os convites</option>
              {columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {/* Older invites printed the link itself; new ones use the «Link» element. */}
              {field.column === LINK_COLUMN && <option value={LINK_COLUMN}>{LINK_COLUMN_LABEL}</option>}
            </select>
          </label>
        )}
        {!mapped && (
          <label className={ui.label}>
            {columns || own || field.fixed ? "Texto" : "Texto de exemplo"}
            <input value={field.text} onChange={(e) => onChange({ text: e.target.value })} className={`${ui.input} mt-1.5`} />
            {!columns && !own && !field.fixed && <span className={`${ui.hint} mt-1.5 block font-normal`}>Depois de juntar os convidados, escolha a coluna com os nomes.</span>}
          </label>
        )}
        {isVenue && (
          <div className="space-y-1.5">
            <label className={ui.label}>
              Local no mapa
              <input
                value={field.map ?? ""}
                onChange={(e) => onChange({ map: e.target.value })}
                placeholder="https://maps.app.goo.gl/… ou a morada"
                className={`${ui.input} mt-1.5 ${field.map?.trim() ? "" : "border-wine/50"}`}
              />
            </label>
            {eventMap && field.map?.trim() !== eventMap && (
              <button type="button" onClick={() => onChange({ map: eventMap })} className={`${ui.secondary} w-full py-1.5 text-[13px]`} data-use-event-map>
                <MapPin size={14} /> Usar o local do evento
              </button>
            )}
            {eventMap && field.map?.trim() === eventMap && <p className="text-[13px] text-muted">É o local das definições do evento.</p>}
            <p className={ui.hint}>
              No Google Maps, procure o local e toque em <b>Partilhar → Copiar link</b>, depois cole aqui. Também pode escrever a morada.
            </p>
            {field.map?.trim() && (
              <p className="flex items-center justify-between gap-2 text-[13px]">
                <span className="text-muted">{isLink(field.map) ? "Link do mapa." : "Procura esta morada no Google Maps."}</span>
                <a href={mapUrl(field.map)} target="_blank" rel="noopener noreferrer" className="font-medium text-wine underline-offset-2 hover:underline" data-map-open>
                  Abrir
                </a>
              </p>
            )}
            <p className={ui.hint}>No PDF, tocar no texto abre o mapa.</p>
          </div>
        )}
        {field.href !== undefined && (
          <div className="space-y-1.5">
            <label className={ui.label}>
              Link
              <input
                value={field.href}
                onChange={(e) => onChange({ href: e.target.value })}
                placeholder="https://…"
                inputMode="url"
                className={`${ui.input} mt-1.5 ${customUrl(field.href) ? "" : "border-wine/50"}`}
              />
            </label>
            {field.href.trim() && !customUrl(field.href) ? (
              <p className="text-[13px] text-danger">Não parece um endereço da internet.</p>
            ) : customUrl(field.href) ? (
              <p className="flex items-center justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate text-muted">{customUrl(field.href)}</span>
                <a href={customUrl(field.href)} target="_blank" rel="noopener noreferrer" className="shrink-0 font-medium text-wine underline-offset-2 hover:underline" data-href-open>
                  Abrir
                </a>
              </p>
            ) : null}
            <p className={ui.hint}>Um site, um álbum de fotos, um vídeo, um formulário… No PDF, tocar no texto abre-o.</p>
          </div>
        )}
        {field.link === "gifts" && (
          <p className={ui.hint}>No PDF, tocar no texto abre a lista de presentes na página de cada convidado. A lista muda-se no menu da conta → Lista de presentes.</p>
        )}
        {field.whatsapp && <WhatsAppSettings field={field} columns={columns} rows={rows ?? null} onChange={onChange} />}
        {fieldIcon(field) && <IconModePicker field={field} onChange={onChange} />}
      </Group>

      <Section
        {...section("Fonte")}
        summary={
          layout?.overflow ? (
            <span className="font-medium text-danger">Não cabe na caixa</span>
          ) : (
            <>
              <span className="truncate" style={{ fontFamily: `"${font?.css}"` }}>{font?.label}</span>· {Math.round((usedSize ?? field.maxSize) * 10) / 10} pt
            </>
          )
        }
      >
        <FontPicker value={field.fontId} sample={sample} onChange={(fontId) => onChange({ fontId })} />
        <div className="grid grid-cols-2 items-end gap-2">
          <NumberInput label="Tamanho" suffix="pt" value={field.maxSize} min={4} max={300} onChange={(v) => onChange({ maxSize: v })} />
          <label className="flex h-[38px] items-center gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={field.uppercase}
              onChange={(e) => onChange({ uppercase: e.target.checked })}
              className="h-4 w-4 accent-wine"
            />
            Maiúsculas
          </label>
        </div>
        {layout?.overflow ? (
          <p className="text-[13px] text-danger">Não cabe na caixa. Aumente a caixa ou escolha «Mais linhas».</p>
        ) : usedSize && usedSize < field.maxSize - 0.05 ? (
          <p className={ui.hint}>
            Reduzido para {usedSize.toFixed(1)} pt para caber{layout && layout.lines.length > 1 ? `, em ${layout.lines.length} linhas` : ""}.
          </p>
        ) : layout && layout.lines.length > 1 ? (
          <p className={ui.hint}>Em {layout.lines.length} linhas.</p>
        ) : null}
      </Section>

      <Section {...section("Cor")} summary={colourSummary(field.color)}>
        <ColourPicker value={field.color} onChange={(color) => onChange({ color })} />
      </Section>

      <Section
        {...section("Disposição")}
        summary={`${ALIGN_LABEL[field.align]} · ${field.fit === "wrap" ? "mais linhas" : "reduzir letra"}`}
      >
        <Segmented<Align>
          label="Alinhamento"
          value={field.align}
          onChange={(align) => onChange({ align })}
          options={[
            { value: "left", label: <AlignLeft size={16} />, title: "Alinhar à esquerda" },
            { value: "center", label: <AlignCenter size={16} />, title: "Centrar" },
            { value: "right", label: <AlignRight size={16} />, title: "Alinhar à direita" },
          ]}
        />
        <div className="space-y-1.5">
          <span className={ui.label}>Quando o texto é comprido</span>
          <Segmented<Fit>
            label="Quando o texto é comprido"
            value={field.fit}
            onChange={(fit) => onChange({ fit })}
            options={[
              { value: "shrink", label: "Reduzir letra" },
              { value: "wrap", label: "Mais linhas" },
            ]}
          />
        </div>
        {field.fit === "wrap" && (
          <NumberInput label="Máximo de linhas" value={field.maxLines} min={1} max={20} onChange={(v) => onChange({ maxLines: Math.round(v) })} />
        )}
      </Section>

      {visibility}
      {moreToggle}
      {more && (
        <div className="space-y-4 px-5 pb-5">
          {mapped && field.column !== LINK_COLUMN && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <label className={ui.label}>
                  Antes do valor
                  <input value={field.prefix} onChange={(e) => onChange({ prefix: e.target.value })} className={`${ui.input} mt-1.5`} />
                </label>
                <label className={ui.label}>
                  Depois do valor
                  <input value={field.suffix} onChange={(e) => onChange({ suffix: e.target.value })} className={`${ui.input} mt-1.5`} />
                </label>
              </div>
              {field.suffixOne !== "" && (
                <label className={ui.label}>
                  Depois do valor, quando é 1
                  <input value={field.suffixOne} onChange={(e) => onChange({ suffixOne: e.target.value })} className={`${ui.input} mt-1.5`} />
                </label>
              )}
              <p className={ui.hint}>
                Por exemplo «Mesa » antes de 4 dá «Mesa 4». Só aparece quando o convidado tem valor.
                {field.suffixOne !== "" && " Com 1, usa o texto «quando é 1»: «Válido para 1 pessoa»."}
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="Tamanho mínimo" suffix="pt" value={field.minSize} min={4} max={field.maxSize} onChange={(v) => onChange({ minSize: v })} />
            <NumberInput label="Espaço entre letras" value={field.letterSpacing} min={-100} max={1000} step={10} onChange={(v) => onChange({ letterSpacing: v })} />
          </div>
          {field.fit === "wrap" && (
            <NumberInput label="Altura da linha" value={field.lineHeight} min={0.6} max={3} step={0.1} onChange={(v) => onChange({ lineHeight: v })} />
          )}
          <div className="space-y-1.5">
            <span className={ui.label}>Na vertical</span>
            <Segmented<VAlign>
              label="Na vertical"
              value={field.vAlign}
              onChange={(vAlign) => onChange({ vAlign })}
              options={[
                { value: "top", label: "Topo" },
                { value: "middle", label: "Meio" },
                { value: "bottom", label: "Base" },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {mmInput("x", "X (mm)")}
            {mmInput("y", "Y (mm)")}
            {mmInput("w", "Largura (mm)")}
            {mmInput("h", "Altura (mm)")}
          </div>
          <p className={ui.hint}>Setas movem o campo (Shift: mais depressa). Ctrl+D duplica. Alt ao arrastar desliga o encaixe.</p>
        </div>
      )}
      {deleteButton}
    </div>
  );
}

/** Settings of a picture: replace it, its width (the height follows), position. */
function ImagePanel({
  field,
  onChange,
  moreToggle,
  more,
  mmInput,
  deleteButton,
  visibility,
}: {
  field: Field;
  onChange: (patch: Partial<Field>) => void;
  visibility: ReactNode;
  moreToggle: ReactNode;
  more: boolean;
  mmInput: (key: "x" | "y", label: string) => ReactNode;
  deleteButton: ReactNode;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const ratio = field.imageRatio || field.w / field.h;

  async function replace(file: File) {
    try {
      const img = await readPlacedImage(file);
      // Same width, new proportions.
      onChange({ image: img.dataUrl, imageRatio: img.ratio, h: field.w / img.ratio });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <Group title="Imagem">
        <p className={ui.hint}>Arraste para mudar o sítio; o canto muda o tamanho sem a deformar.</p>
        {field.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={field.image} alt="" className="max-h-32 w-full rounded-xl border border-hairline bg-[repeating-conic-gradient(#f3efec_0_25%,#fff_0_50%)] bg-[length:16px_16px] object-contain p-2" />
        )}
        <button onClick={() => fileRef.current?.click()} className={`${ui.secondary} w-full`}>
          <ImageUp size={16} /> Trocar imagem
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void replace(f);
            e.target.value = "";
          }}
        />
        {error && <p className="text-[13px] text-danger">{error}</p>}
        <NumberInput
          label="Largura"
          suffix="mm"
          value={toMm(field.w)}
          min={toMm(MIN_BOX)}
          onChange={(v) => onChange({ w: v * PT_PER_MM, h: (v * PT_PER_MM) / ratio })}
        />
        <p className={ui.hint}>Para imprimir nítido, use uma imagem com pelo menos 1000 px de largura. PNG com fundo transparente fica melhor.</p>
      </Group>
      {visibility}
      {moreToggle}
      {more && (
        <div className="space-y-3 px-5 pb-5">
          <div className="grid grid-cols-2 gap-2">
            {mmInput("x", "X (mm)")}
            {mmInput("y", "Y (mm)")}
          </div>
        </div>
      )}
      {deleteButton}
    </div>
  );
}

/**
 * "Mostrar em": every invite (default) or only some, chosen by a column of the guest
 * list: guests whose column has a given value, or has anything written.
 */
function Visibility({
  field,
  columns,
  rows,
  onChange,
  section,
}: {
  field: Field;
  columns: string[] | null;
  rows: Record<string, string>[] | null;
  onChange: (patch: Partial<Field>) => void;
  section: { title: string; open: boolean; onToggle: () => void };
}) {
  const cond = field.showIf?.column ? field.showIf : null;
  const cols = (columns ?? []).filter((c) => c !== LINK_COLUMN);
  const values = cond && rows ? [...new Set(rows.map((r) => (r[cond.column] ?? "").trim()).filter(Boolean))].slice(0, 200) : [];
  const count = cond && rows ? rows.filter((r) => fieldShows(field, r)).length : null;
  const listId = `showif-${field.id}`;

  return (
    <Section {...section} summary={field.showIf ? "Só em alguns" : "Todos os convites"}>
      <Segmented<"all" | "some">
        label="Mostrar em"
        value={cond ? "some" : "all"}
        onChange={(v) => onChange({ showIf: v === "all" ? null : { column: field.showIf?.column || cols[0] || "", value: field.showIf?.value ?? "" } })}
        options={[
          { value: "all", label: "Todos os convites" },
          { value: "some", label: "Só em alguns" },
        ]}
      />
      {cond && cols.length === 0 && <p className={ui.hint}>Junte primeiro a lista de convidados: escolhe-se pelos valores de uma coluna.</p>}
      {cond && cols.length > 0 && (
        <>
          <label className={ui.label}>
            Quando a coluna
            <select
              value={cond.column}
              onChange={(e) => onChange({ showIf: { column: e.target.value, value: "" } })}
              className={`${ui.input} mt-1.5`}
            >
              {!cols.includes(cond.column) && <option value={cond.column}>{cond.column || "Escolha"}</option>}
              {cols.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.label}>
            tem o valor
            <input
              list={listId}
              value={cond.value}
              onChange={(e) => onChange({ showIf: { column: cond.column, value: e.target.value } })}
              placeholder="Qualquer valor"
              autoComplete="off"
              className={`${ui.input} mt-1.5`}
            />
            <datalist id={listId}>
              {values.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </label>
          <p className={ui.hint} data-showif-count={count ?? undefined}>
            {count !== null && rows ? `Aparece em ${count} de ${rows.length} ${rows.length === 1 ? "convite" : "convites"}. ` : ""}
            Vazio = em quem tiver alguma coisa escrita nessa coluna. Para escolher um a um, crie uma coluna (por exemplo «VIP») e marque com x.
          </p>
        </>
      )}
    </Section>
  );
}


/** WhatsApp: the hosts' number and the message each guest sends. */
function WhatsAppSettings({
  field,
  columns,
  rows,
  onChange,
}: {
  field: Field;
  columns: string[] | null;
  rows: Record<string, string>[] | null;
  onChange: (patch: Partial<Field>) => void;
}) {
  const w = field.whatsapp!;
  const set = (patch: Partial<typeof w>) => onChange({ whatsapp: { ...w, ...patch } });
  const msgRef = useRef<HTMLTextAreaElement>(null);
  const number = waNumber(w.phone);
  const example = rows?.[0] ?? null;
  const insert = (col: string) => {
    const el = msgRef.current;
    const at = el ? el.selectionStart : w.message.length;
    const end = el ? el.selectionEnd : at;
    set({ message: `${w.message.slice(0, at)}{${col}}${w.message.slice(end)}` });
  };
  return (
    <div className="space-y-3">
      <label className={ui.label}>
        Número de WhatsApp
        <input
          value={w.phone}
          onChange={(e) => set({ phone: e.target.value })}
          inputMode="tel"
          placeholder="84 123 4567"
          className={`${ui.input} mt-1.5 ${number ? "" : "border-wine/50"}`}
        />
        <span className={`${ui.hint} mt-1 block font-normal`}>
          {number ? `Abre a conversa com +${number}.` : "O número que recebe as confirmações. Sem indicativo, conta como Moçambique (+258)."}
        </span>
      </label>
      <label className={ui.label}>
        Mensagem
        <textarea
          ref={msgRef}
          value={w.message}
          onChange={(e) => set({ message: e.target.value })}
          rows={3}
          className={`${ui.input} mt-1.5 resize-y leading-snug`}
        />
      </label>
      {columns && columns.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Pôr na mensagem">
          <span className="text-[12px] text-muted">Pôr na mensagem:</span>
          {columns
            .filter((c) => c !== LINK_COLUMN)
            .map((c) => (
              <button key={c} type="button" onClick={() => insert(c)} className="rounded-lg bg-linen px-2 py-0.5 text-[12px] font-medium text-ink hover:bg-wine-soft hover:text-wine">
                {`{${c}}`}
              </button>
            ))}
        </div>
      )}
      {number && (
        <p className="rounded-xl bg-linen/60 px-3 py-2 text-[12.5px] leading-snug text-ink/80" data-whatsapp-example>
          <span className="block text-[11.5px] font-semibold uppercase tracking-wide text-muted">{example ? "Exemplo, do primeiro convidado" : "Exemplo"}</span>
          {waMessage(w.message, example) || "(sem mensagem)"}
          <a href={waUrl(w, example)} target="_blank" rel="noopener noreferrer" className="mt-1 block font-medium text-wine underline-offset-2 hover:underline" data-whatsapp-open>
            Abrir no WhatsApp
          </a>
        </p>
      )}
      <p className={ui.hint}>No PDF, tocar no texto abre o WhatsApp com esta mensagem. Cada convidado envia a sua.</p>
    </div>
  );
}

/** Só texto / Ícone e texto / Só ícone, for elements that have an icon. */
function IconModePicker({ field, onChange }: { field: Field; onChange: (patch: Partial<Field>) => void }) {
  const name = fieldIcon(field)!;
  return (
    <div className="space-y-1.5">
      <span className={ui.label}>Ícone</span>
      <Segmented<IconMode>
        label="Ícone"
        value={iconModeOf(field)}
        onChange={(iconMode) => onChange({ iconMode })}
        options={[
          { value: "text", label: "Texto", title: "Só o texto" },
          { value: "both", label: (<><IconGlyph name={name} size={15} /> Texto</>), title: "O ícone e o texto" },
          { value: "icon", label: <span aria-label="Só o ícone"><IconGlyph name={name} size={16} /></span>, title: "Só o ícone" },
        ]}
      />
      {iconModeOf(field) !== "text" && (
        <div role="group" aria-label="Escolher ícone" className="grid grid-cols-8 gap-1 pt-1">
          {ICON_CHOICES.map((c) => (
            <button
              key={c.name}
              type="button"
              title={c.label}
              aria-label={c.label}
              aria-pressed={name === c.name}
              onClick={() => onChange({ icon: c.name })}
              className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
                name === c.name ? "bg-wine text-white" : "text-ink/70 hover:bg-linen hover:text-ink"
              }`}
            >
              <IconGlyph name={c.name} size={16} />
            </button>
          ))}
        </div>
      )}
      {iconModeOf(field) === "both" && (
        <div className="space-y-1.5 pt-1.5">
          <span className={ui.label}>Posição do ícone</span>
          <Segmented<IconPos>
            label="Posição do ícone"
            value={field.iconPos ?? "left"}
            onChange={(iconPos) => {
              // Above / below needs two rows: grow a short box (around its centre) so the letters keep their size.
              const need = field.maxSize * 2.7;
              if ((iconPos === "top" || iconPos === "bottom") && field.h < need) onChange({ iconPos, h: need, y: Math.max(0, field.y - (need - field.h) / 2) });
              else onChange({ iconPos });
            }}
            options={[
              { value: "left", label: <ArrowLeft size={15} aria-label="Antes do texto" />, title: "Antes do texto" },
              { value: "right", label: <ArrowRight size={15} aria-label="Depois do texto" />, title: "Depois do texto" },
              { value: "top", label: <ArrowUp size={15} aria-label="Em cima do texto" />, title: "Em cima do texto" },
              { value: "bottom", label: <ArrowDown size={15} aria-label="Em baixo do texto" />, title: "Em baixo do texto" },
            ]}
          />
        </div>
      )}
    </div>
  );
}
