"use client";

import { useEffect, useState } from "react";
import { qrPath } from "@/lib/qr";

const QR = qrPath("https://pureinvites.vercel.app/r/0000000000000000000000");

const NAMES = ["Ana Machava", "João Silva", "Família Mondlane", "Maria da Conceição", "Carlos Tembe"];

/** One invitation card in the stack, written in the same fonts the editor uses. */
function Card({ name, faded = false, className = "", style }: { name: string; faded?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`absolute inset-0 flex flex-col items-center rounded-[6px] bg-[#fcf8f1] px-8 pt-10 text-center shadow-paper ${className}`}
      style={style}
    >
      <div className="pointer-events-none absolute inset-3 rounded-[3px] border border-[#b8995f]/70" />
      <div className="pointer-events-none absolute inset-[18px] rounded-[2px] border border-[#b8995f]/40" />
      <p className="text-[46px] leading-none text-[#b08d57]" style={{ fontFamily: '"PI Great Vibes"' }}>
        Convite
      </p>
      <p className="mt-5 text-[9px] tracking-[0.18em] text-[#5c4533]" style={{ fontFamily: '"PI Prata"' }}>
        TEMOS O PRAZER DE CONVIDAR
      </p>
      <p
        className={`mt-4 min-h-[44px] text-[30px] leading-tight text-[#3b2f2f] transition-opacity duration-300 ${faded ? "opacity-0" : "opacity-100"}`}
        style={{ fontFamily: '"PI Great Vibes"' }}
        data-hero-name
      >
        {name}
      </p>
      <span className="mt-1 h-px w-40 border-t border-dotted border-[#b8995f]" />
      <p className="mt-4 text-[10px] text-[#5c4533]" style={{ fontFamily: '"PI Prata"' }}>
        para celebrar connosco o nosso casamento
      </p>
      <p className="mt-3 text-[30px] leading-none text-[#b08d57]" style={{ fontFamily: '"PI Great Vibes"' }}>
        Ana &amp; João
      </p>
      <p className="mt-4 text-[10px] text-[#5c4533]" style={{ fontFamily: '"PI Prata"' }}>
        Sábado, 13 de Março de 2027
      </p>
      <p className="text-[10px] text-[#5c4533]" style={{ fontFamily: '"PI Prata"' }}>
        Jardim Tunduru, Maputo
      </p>
      {/* Every invitation carries its own QR code to answer. */}
      <div className="mt-auto mb-9 flex items-center gap-2.5">
        <svg viewBox={`0 0 ${QR.size} ${QR.size}`} className="h-[54px] w-[54px] bg-white" aria-hidden>
          <path d={QR.path} fill="#3b2f2f" />
        </svg>
        <span className="text-left text-[9px] leading-snug text-[#5c4533]" style={{ fontFamily: '"PI Prata"' }}>
          Confirme a presença
          <br />
          com a câmara do telemóvel
        </span>
      </div>
    </div>
  );
}

/**
 * The idea of the product in one picture: a stack of invitations, all the same
 * design, each with a different name. The top name changes every few seconds.
 */
export default function InviteStack() {
  const [i, setI] = useState(0);
  const [fade, setFade] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      setFade(true);
      setTimeout(() => {
        setI((n) => (n + 1) % NAMES.length);
        setFade(false);
      }, 350);
    }, 2600);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative mx-auto aspect-[148/210] w-[300px] sm:w-[340px]" aria-label="Convites com o mesmo design e nomes diferentes" role="img">
      <Card name={NAMES[(i + 2) % NAMES.length]} style={{ transform: "rotate(-7deg) translate(-22px, 10px)" }} className="opacity-90" />
      <Card name={NAMES[(i + 1) % NAMES.length]} style={{ transform: "rotate(5deg) translate(20px, 4px)" }} className="opacity-95" />
      {/* Only the name changes, like a mail merge in front of your eyes. */}
      <Card name={NAMES[i]} faded={fade} />
    </div>
  );
}
