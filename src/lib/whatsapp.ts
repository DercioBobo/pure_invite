// «Confirmar por WhatsApp»: a wa.me link that opens a chat with the hosts, the message already written.

export interface WhatsApp {
  /** The hosts' number, as typed ("84 123 4567", "+258 84…", "00351…"). */
  phone: string;
  /** The message, with {Coluna} for the guest's values ("Olá! Confirmo a presença de {Nome}."). */
  message: string;
}

export const DEFAULT_MESSAGE = "Olá! Confirmo a presença de {Nome}.";

/**
 * Digits for wa.me (country code, no "+"), or "" when it can't be a number.
 * A Mozambican mobile written without the country code (84 123 4567) gets 258.
 */
export function waNumber(input: string | undefined): string {
  const raw = (input ?? "").trim();
  let digits = raw.replace(/\D/g, "");
  if (!raw.startsWith("+") && digits.startsWith("00")) digits = digits.slice(2);
  else if (!raw.startsWith("+") && /^8[2-7]\d{7}$/.test(digits)) digits = `258${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

/** The message for one guest: {Coluna} → their value ({Nome} → "Ana Machava"); unknown names are left out. */
export function waMessage(message: string, row: Record<string, string> | null): string {
  return message
    .replace(/\{([^}]+)\}/g, (_, key: string) => (row?.[key.trim()] ?? "").trim())
    .replace(/[ \t]+/g, " ")
    .replace(/ ([.,!?;:])/g, "$1")
    .trim();
}

/** https://wa.me/258841234567?text=… for one guest, or "" without a valid number. */
export function waUrl(w: WhatsApp | undefined, row: Record<string, string> | null): string {
  const n = waNumber(w?.phone);
  if (!n) return "";
  const text = waMessage(w?.message ?? "", row);
  return text ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : `https://wa.me/${n}`;
}
