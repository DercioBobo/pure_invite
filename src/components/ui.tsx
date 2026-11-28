"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Class names shared by every screen, so buttons and inputs look the same everywhere. */
export const ui = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-wine px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-wine-deep disabled:cursor-not-allowed disabled:opacity-40",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-hairline bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-ink/25 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40",
  ghost:
    "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-linen/70 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40",
  icon: "inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-linen hover:text-ink disabled:pointer-events-none disabled:opacity-30",
  input:
    "w-full rounded-xl border border-hairline bg-white px-3 py-2 text-sm text-ink placeholder:text-muted/60 transition-colors hover:border-ink/20 focus:border-wine focus:outline-none",
  label: "block text-[13px] font-medium text-ink/80",
  hint: "text-[13px] leading-relaxed text-muted",
};

/** Small heading for a group of settings. Sentence case, no shouting. */
export function GroupTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[13px] font-semibold text-ink">{children}</h3>;
}

/** A segmented control: a few mutually exclusive options. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-linen/70 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-label={o.title}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors ${
            value === o.value ? "bg-paper text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A button that opens a small floating menu; closes on outside click or Escape. */
export function Menu({
  trigger,
  children,
  align = "right",
  label,
  triggerProps,
}: {
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  label: string;
  triggerProps?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)} {...triggerProps}>
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-40 mt-2 min-w-60 rounded-2xl border border-hairline bg-paper p-1.5 shadow-float ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  icon,
  children,
  onClick,
  danger,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-linen/70 ${
        danger ? "text-danger" : "text-ink"
      }`}
    >
      {icon && <span className="text-muted">{icon}</span>}
      {children}
    </button>
  );
}
