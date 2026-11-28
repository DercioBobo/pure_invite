"use client";

import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { ui } from "./ui";

export default function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full flex-col rounded-3xl bg-paper shadow-float ${wide ? "max-w-5xl" : "max-w-lg"}`}
      >
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
          <div>
            <h2 className="font-display text-[26px] font-semibold leading-tight">{title}</h2>
            {description && <p className={`${ui.hint} mt-1`}>{description}</p>}
          </div>
          <button onClick={onClose} className={ui.icon} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-hairline px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/** Kept for the dialogs: same styles as the rest of the app. */
export const btn = { primary: ui.primary, secondary: ui.secondary, ghost: ui.ghost };
