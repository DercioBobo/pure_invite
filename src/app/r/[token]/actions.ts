"use server";

import { refresh } from "next/cache";
import type { PickResult } from "@/lib/gifts";
import type { RsvpResult, RsvpState } from "@/lib/rsvp";
import { createClient } from "@/lib/supabase/server";

/**
 * Saves the guest's answer. A plain form post, so it also works on phones where
 * JavaScript is slow or off. The database function checks the link, deadline,
 * companion limit and rate limit.
 */
export async function submitRsvp(_prev: RsvpState, form: FormData): Promise<RsvpState> {
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_rsvp", {
    p_token: text("token") ?? "",
    p_response: text("response") ?? "",
    p_companions: Math.max(0, Math.floor(Number(text("companions") ?? 0) || 0)),
    p_dietary: text("dietary"),
    p_message: text("message"),
  });
  if (error || !data) return { ok: false, error: "server" };
  return data as unknown as RsvpResult;
}

/** Called by the page after it loads in a browser, so link-preview bots do not count as opens. */
export async function markOpened(token: string): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("mark_invite_opened", { p_token: token });
}

/**
 * Chooses a gift from the list (or changes how many, or gives it up with 0). The database
 * locks the gift, so two guests can never take the last one. The page then reloads to
 * show what others took in the meantime.
 */
export async function pickGift(token: string, giftId: string, quantity: number): Promise<PickResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pick_gift", {
    p_token: token,
    p_gift_id: giftId,
    p_quantity: Math.max(0, Math.min(999, Math.floor(quantity) || 0)),
  });
  refresh();
  if (error || !data) return { ok: false, error: "server" };
  return data as unknown as PickResult;
}
