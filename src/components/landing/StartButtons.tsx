"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadSaved } from "@/lib/storage";
import { ui } from "../ui";

/**
 * "Criar convites", or "Continuar o meu convite" when this browser already has
 * work in progress (saved automatically by the editor).
 */
export default function StartButtons({ size = "lg" }: { size?: "lg" | "md" }) {
  const [resume, setResume] = useState<string | null>(null);

  useEffect(() => {
    loadSaved()
      .then(({ project, design }) => {
        if (design || project?.fields.length) setResume(project?.eventName || design?.name.replace(/\.[^.]+$/, "") || "o seu convite");
      })
      .catch(() => {});
  }, []);

  const big = size === "lg" ? "px-6 py-3.5 text-base" : "";
  return (
    <div className="flex flex-wrap items-center gap-3">
      {resume ? (
        <>
          <Link href="/criar" className={`${ui.primary} ${big}`} data-resume>
            Continuar o meu convite <ArrowRight size={18} />
          </Link>
          <span className="text-sm text-muted">«{resume}» está guardado neste navegador.</span>
        </>
      ) : (
        <Link href="/criar" className={`${ui.primary} ${big}`}>
          Criar convites <ArrowRight size={18} />
        </Link>
      )}
    </div>
  );
}
