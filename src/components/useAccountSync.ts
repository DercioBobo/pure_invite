"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GuestList } from "@/lib/guests";
import { createClient } from "@/lib/supabase/client";
import { createEvent, fetchLinkTokens, saveDesign, syncGuests, type EventDetails } from "@/lib/sync";
import type { Design, Field } from "@/lib/types";

export type SyncStatus =
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "synced"; at: number }
  | { kind: "error"; message: string };

interface Input {
  restored: boolean;
  eventId: string | null;
  setEventId: (id: string | null) => void;
  design: Design | null;
  fields: Field[];
  guests: GuestList | null;
  nameOf: (row: Record<string, string>, i: number) => string;
}

const EMPTY_GUESTS: GuestList = { columns: [], rows: [], ids: [] };

/**
 * Keeps the editor's event in the host's account: creates it on the first save (automatic once
 * signed in with a design),
 * then pushes design/fields/guest changes 2 s after they happen.
 */
export function useAccountSync({ restored, eventId, setEventId, design, fields, guests, nameOf }: Input) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [email, setEmail] = useState<string | null>(null);
  const [status, setStatus] = useState<SyncStatus>({ kind: "idle" });

  // What the account already has, to send only what changed.
  const synced = useRef<{ eventId?: string; design?: Design | null; fields?: Field[]; guests?: GuestList | null }>({});
  const latest = useRef({ eventId, design, fields, guests, nameOf });
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latest.current = { eventId, design, fields, guests, nameOf };
  });

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
      setEmail(data.user?.email ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const syncNow = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const run = (async () => {
      do {
        again.current = false;
        const { eventId: id, design: d, fields: f, guests: g, nameOf: name } = latest.current;
        if (!id) return;
        if (synced.current.eventId !== id) synced.current = { eventId: id };
        const s = synced.current;
        setStatus({ kind: "syncing" });
        if (d && (d !== s.design || f !== s.fields)) {
          await saveDesign(id, d, f, d !== s.design);
          s.design = d;
          s.fields = f;
        }
        if (g !== s.guests && (g || s.guests)) {
          await syncGuests(id, g ?? EMPTY_GUESTS, name);
          s.guests = g;
        }
      } while (again.current);
      setStatus({ kind: "synced", at: Date.now() });
    })()
      .catch((e: Error) => setStatus({ kind: "error", message: e.message }))
      .finally(() => {
        running.current = null;
      });
    running.current = run;
    return run;
  }, []);

  // Push changes 2 s after the last edit while signed in and linked to an event.
  useEffect(() => {
    if (!restored || !userId || !eventId) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void syncNow(), 2000);
  }, [restored, userId, eventId, design, fields, guests, syncNow]);

  /** First save: creates the event in the account, then uploads everything. */
  const saveToAccount = useCallback(
    async (name: string, details?: Partial<EventDetails> | null): Promise<boolean> => {
      setStatus({ kind: "syncing" });
      try {
        const id = await createEvent(name, details);
        latest.current = { ...latest.current, eventId: id };
        setEventId(id);
        await syncNow();
        return true;
      } catch (e) {
        setStatus({ kind: "error", message: (e as Error).message });
        return false;
      }
    },
    [setEventId, syncNow],
  );

  /** After opening an event from the account: it is already in sync. */
  const markSynced = useCallback((id: string, d: Design | null, f: Field[], g: GuestList | null) => {
    synced.current = { eventId: id, design: d, fields: f, guests: g };
    setStatus({ kind: "synced", at: Date.now() });
  }, []);

  /** Syncs first, then returns each guest's link token. */
  const getLinkTokens = useCallback(async () => {
    const id = latest.current.eventId;
    if (!id) throw new Error("Guarde primeiro o evento na conta.");
    await syncNow();
    if (synced.current.guests !== latest.current.guests) throw new Error("A lista de convidados ainda não foi guardada na conta.");
    return fetchLinkTokens(id);
  }, [syncNow]);

  const signOut = useCallback(() => createClient().auth.signOut(), []);

  return { userId, email, status, syncNow, saveToAccount, markSynced, getLinkTokens, signOut };
}
