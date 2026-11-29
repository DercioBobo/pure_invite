// Shared types and wording for the guest's RSVP page.

export type Response = "yes" | "no" | "maybe";

export interface InviteView {
  /** seats: how many people this invite is for, guest included (null = the event's companion setting). */
  guest: { name: string; seats?: number | null };
  event: {
    name: string;
    type: string;
    starts_at: string | null;
    timezone: string;
    venue_name: string | null;
    venue_address: string | null;
    map_url: string | null;
    rsvp_deadline: string | null;
    allow_companions: boolean;
    max_companions: number;
    ask_dietary: boolean;
    ask_message: boolean;
  };
  rsvp: { response: Response; companions: number; dietary: string | null; message: string | null; responded_at: string } | null;
  can_respond: boolean;
}

export type RsvpResult =
  | { ok: true; rsvp: { response: Response; companions: number; dietary: string | null; message: string | null } }
  | { ok: false; error: string; max?: number };

export type RsvpState = RsvpResult | null;

/** Guest-facing explanation of what went wrong, and what to do. */
export function rsvpError(r: Extract<RsvpResult, { ok: false }>): string {
  switch (r.error) {
    case "invalid_link":
      return "Este convite já não é válido. Peça um novo link aos anfitriões.";
    case "closed":
      return "As respostas a este convite já fecharam.";
    case "too_many":
      return "Mudou a resposta muitas vezes seguidas. Tente de novo daqui a alguns minutos.";
    case "too_many_companions":
      return `Pode trazer no máximo ${r.max ?? 0} ${r.max === 1 ? "acompanhante" : "acompanhantes"}.`;
    case "invalid_response":
      return "Escolha se vai, se não vai ou se talvez vá.";
    default:
      return "Não foi possível enviar a resposta. Verifique a ligação à internet e tente de novo.";
  }
}

export const RESPONSE_LABEL: Record<Response, string> = { yes: "Vou", maybe: "Talvez", no: "Não vou" };

/** "Vou, com 2 acompanhantes" */
export function describeAnswer(response: Response, companions: number): string {
  if (response !== "yes" || companions <= 0) return RESPONSE_LABEL[response];
  return `Vou, com ${companions} ${companions === 1 ? "acompanhante" : "acompanhantes"}`;
}
