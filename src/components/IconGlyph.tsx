import { ICON_FILLED, ICON_PATHS, ICON_STROKE, type IconName } from "@/lib/icons";

/** One of the printed icons, drawn in the UI at the size of the lucide ones beside it. */
export function IconGlyph({ name, size = 18 }: { name: IconName; size?: number }) {
  const filled = ICON_FILLED.has(name);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        d={ICON_PATHS[name]}
        fill={filled ? "currentColor" : "none"}
        stroke={filled ? "none" : "currentColor"}
        strokeWidth={ICON_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The WhatsApp logo, for buttons and lists. */
export const WhatsAppLogo = ({ size = 18 }: { size?: number }) => <IconGlyph name="whatsapp" size={size} />;
