// Plain module (no "use client") so server and client components get the same class names.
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
