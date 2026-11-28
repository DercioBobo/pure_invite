"use client";

import type { ReactNode } from "react";
import { FONTS } from "@/lib/fonts";
import { PT_PER_MM, type TextLayout } from "@/lib/layout";
import { LINK_COLUMN, LINK_COLUMN_LABEL, MIN_QR_PT } from "@/lib/qr";
import type { Align, Field, Fit, VAlign } from "@/lib/types";

export const MIN_BOX = 12; // pt
export const toMm = (pt: number) => Math.round((pt / PT_PER_MM) * 10) / 10;

const input = "w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-stone-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">{title}</h3>
      {children}
    </section>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="text-xs text-stone-600" role="group" aria-label={label}>
      {label}
      <div className="mt-1 grid overflow-hidden rounded-lg border border-stone-300" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
        {options.map(([v, text]) => (
          <button
            key={v}
            onClick={() => onChange(v)}
            aria-pressed={value === v}
            className={`py-1.5 text-sm ${value === v ? "bg-stone-900 text-white" : "hover:bg-stone-50"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-xs text-stone-600">
      {label}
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
        className={`${input} mt-1`}
      />
    </label>
  );
}

export default function FieldPanel({
  field,
  layout,
  columns,
  onChange,
  onDelete,
}: {
  field: Field;
  layout?: TextLayout;
  /** Guest-list columns, or null when no list is loaded. */
  columns: string[] | null;
  onChange: (patch: Partial<Field>) => void;
  onDelete: () => void;
}) {
  const mmInput = (key: "x" | "y" | "w" | "h", label: string) => (
    <NumberInput
      label={label}
      value={toMm(field[key])}
      min={key === "w" || key === "h" ? toMm(MIN_BOX) : 0}
      step={0.5}
      onChange={(v) => onChange({ [key]: v * PT_PER_MM })}
    />
  );

  if (field.kind === "qr") {
    const tooSmall = Math.min(field.w, field.h) < MIN_QR_PT;
    return (
      <div className="space-y-4">
        <Section title="QR code">
          <p className="text-xs text-stone-600">
            Cada convite recebe um QR code diferente, que abre a página pessoal do convidado para responder. No PDF, tocar no
            código também abre o link.
          </p>
          <label className="block text-xs text-stone-600">
            Nome do campo
            <input value={field.label} onChange={(e) => onChange({ label: e.target.value })} className={`${input} mt-1`} />
          </label>
          <label className="block text-xs text-stone-600">
            Cor
            <div className="mt-1 flex gap-2">
              <input
                type="color"
                value={field.color}
                onChange={(e) => onChange({ color: e.target.value })}
                className="h-9 w-10 rounded border border-stone-300"
              />
              <input
                value={field.color}
                onChange={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange({ color: e.target.value })}
                className={input}
              />
            </div>
          </label>
          <label className="flex items-center gap-2 text-xs text-stone-600">
            <input type="checkbox" checked={field.qrBackground} onChange={(e) => onChange({ qrBackground: e.target.checked })} />
            Fundo branco (recomendado em designs escuros)
          </label>
          <p className="text-xs text-stone-400">Use uma cor escura sobre fundo claro: códigos claros ou com pouco contraste não leem bem.</p>
        </Section>
        <Section title="Tamanho e posição">
          <NumberInput
            label="Tamanho (mm)"
            value={toMm(Math.min(field.w, field.h))}
            min={toMm(MIN_BOX)}
            step={1}
            onChange={(v) => onChange({ w: v * PT_PER_MM, h: v * PT_PER_MM })}
          />
          {tooSmall && <p className="text-xs text-red-600">Abaixo de 2 cm o código pode não ser lido por todos os telemóveis.</p>}
          <div className="grid grid-cols-2 gap-2">
            {mmInput("x", "X (mm)")}
            {mmInput("y", "Y (mm)")}
          </div>
        </Section>
        <button onClick={onDelete} className="w-full rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50">
          Apagar campo
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Section title="Conteúdo">
        <label className="block text-xs text-stone-600">
          Nome do campo
          <input value={field.label} onChange={(e) => onChange({ label: e.target.value })} className={`${input} mt-1`} />
        </label>

        {columns && (
          <label className="block text-xs text-stone-600">
            Vem da coluna
            <select
              value={field.column ?? ""}
              onChange={(e) => onChange({ column: e.target.value || null })}
              className={`${input} mt-1 bg-white`}
            >
              <option value="">— Texto fixo (igual em todos) —</option>
              {columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value={LINK_COLUMN}>{LINK_COLUMN_LABEL}</option>
            </select>
          </label>
        )}

        {!(columns && field.column) && (
          <label className="block text-xs text-stone-600">
            {columns ? "Texto fixo" : "Texto de teste"}
            <input value={field.text} onChange={(e) => onChange({ text: e.target.value })} className={`${input} mt-1`} />
          </label>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-stone-600">
            Antes do valor
            <input
              value={field.prefix}
              placeholder="ex.: Mesa "
              onChange={(e) => onChange({ prefix: e.target.value })}
              className={`${input} mt-1`}
            />
          </label>
          <label className="block text-xs text-stone-600">
            Depois do valor
            <input value={field.suffix} onChange={(e) => onChange({ suffix: e.target.value })} className={`${input} mt-1`} />
          </label>
        </div>
        <p className="-mt-1 text-xs text-stone-400">Só aparecem quando o valor não está vazio.</p>
      </Section>

      <Section title="Letra">
        <label className="block text-xs text-stone-600">
          Tipo de letra
          <select
            value={field.fontId}
            onChange={(e) => onChange({ fontId: e.target.value })}
            className={`${input} mt-1 bg-white`}
          >
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <NumberInput label="Tamanho máx. (pt)" value={field.maxSize} min={4} onChange={(v) => onChange({ maxSize: v })} />
          <NumberInput label="Tamanho mín. (pt)" value={field.minSize} min={4} onChange={(v) => onChange({ minSize: v })} />
        </div>
        {layout && layout.lines.length > 0 && (
          <p className={`text-xs ${layout.overflow ? "text-red-600" : "text-stone-500"}`}>
            {layout.overflow
              ? "O texto não cabe nem no tamanho mínimo. Aumente a caixa, baixe o mínimo ou use várias linhas."
              : `Tamanho usado: ${layout.size.toFixed(1)} pt${layout.lines.length > 1 ? ` · ${layout.lines.length} linhas` : ""}`}
          </p>
        )}

        <label className="block text-xs text-stone-600">
          Cor
          <div className="mt-1 flex gap-2">
            <input
              type="color"
              value={field.color}
              onChange={(e) => onChange({ color: e.target.value })}
              className="h-9 w-10 rounded border border-stone-300"
            />
            <input
              value={field.color}
              onChange={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange({ color: e.target.value })}
              className={input}
            />
          </div>
        </label>

        <div className="grid grid-cols-2 items-end gap-2">
          <NumberInput
            label="Espaço entre letras"
            value={field.letterSpacing}
            min={-100}
            max={1000}
            step={10}
            onChange={(v) => onChange({ letterSpacing: v })}
          />
          <label className="flex h-[34px] items-center gap-2 text-xs text-stone-600">
            <input type="checkbox" checked={field.uppercase} onChange={(e) => onChange({ uppercase: e.target.checked })} />
            MAIÚSCULAS
          </label>
        </div>
      </Section>

      <Section title="Ajuste e posição">
        <label className="block text-xs text-stone-600">
          Quando o texto é comprido
          <select
            value={field.fit}
            onChange={(e) => onChange({ fit: e.target.value as Fit })}
            className={`${input} mt-1 bg-white`}
          >
            <option value="shrink">Uma linha: reduzir o tamanho</option>
            <option value="wrap">Passar para outra linha</option>
          </select>
        </label>
        {field.fit === "wrap" && (
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="Máx. de linhas" value={field.maxLines} min={1} max={20} onChange={(v) => onChange({ maxLines: Math.round(v) })} />
            <NumberInput label="Altura da linha" value={field.lineHeight} min={0.6} max={3} step={0.1} onChange={(v) => onChange({ lineHeight: v })} />
          </div>
        )}

        <Segmented<Align>
          label="Alinhamento"
          value={field.align}
          options={[["left", "Esq."], ["center", "Centro"], ["right", "Dir."]]}
          onChange={(align) => onChange({ align })}
        />
        <Segmented<VAlign>
          label="Na vertical"
          value={field.vAlign}
          options={[["top", "Topo"], ["middle", "Meio"], ["bottom", "Base"]]}
          onChange={(vAlign) => onChange({ vAlign })}
        />

        <div className="grid grid-cols-2 gap-2">
          {mmInput("x", "X (mm)")}
          {mmInput("y", "Y (mm)")}
          {mmInput("w", "Largura (mm)")}
          {mmInput("h", "Altura (mm)")}
        </div>
      </Section>

      <p className="text-xs text-stone-400">
        Setas movem 1 pt (Shift: 10 pt) · Ctrl+D duplica · Ctrl+Z desfaz · Alt ao arrastar desliga o encaixe · Delete apaga.
      </p>

      <button onClick={onDelete} className="w-full rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50">
        Apagar campo
      </button>
    </div>
  );
}
