"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { endOfDayIso, formatEventDate, fromLocalInput, toDateInput, toLocalInput } from "@/lib/dates";
import { deleteEvent, listEvents, loadEventDetails, saveEventDetails, type EventDetails, type EventSummary } from "@/lib/sync";
import Modal, { btn } from "./Modal";

const TYPES: [string, string][] = [
  ["wedding", "Casamento"],
  ["birthday", "Aniversário"],
  ["anniversary", "Bodas / aniversário de casamento"],
  ["graduation", "Graduação"],
  ["baptism", "Batizado"],
  ["baby_shower", "Chá de bebé"],
  ["corporate", "Empresa / gala"],
  ["other", "Outro"],
];

const input = "mt-1 w-full rounded-xl border border-hairline px-2.5 py-1.5 text-sm";

/** Name, date, venue, deadline and RSVP options of the event in the account. */
export function EventDetailsDialog({
  eventId,
  onSaved,
  onClose,
}: {
  eventId: string;
  onSaved: (d: EventDetails) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState<EventDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadEventDetails(eventId).then(setD, (e: Error) => setError(e.message));
  }, [eventId]);

  const set = (patch: Partial<EventDetails>) => setD((cur) => (cur ? { ...cur, ...patch } : cur));
  const setSettings = (patch: Partial<EventDetails["settings"]>) =>
    setD((cur) => (cur ? { ...cur, settings: { ...cur.settings, ...patch } } : cur));

  const mapOk = !d?.map_url || /^https:\/\//.test(d.map_url);

  async function save() {
    if (!d) return;
    setSaving(true);
    setError(null);
    try {
      const clean: EventDetails = {
        ...d,
        name: d.name.trim() || "O meu evento",
        venue_name: d.venue_name?.trim() || null,
        venue_address: d.venue_address?.trim() || null,
        map_url: d.map_url?.trim() || null,
        settings: { ...d.settings, max_companions: d.settings.allow_companions ? Math.max(1, d.settings.max_companions) : 0 },
      };
      await saveEventDetails(eventId, clean);
      onSaved(clean);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Detalhes do evento"
      onClose={onClose}
      footer={
        <>
          <button className={btn.ghost} onClick={onClose}>
            Cancelar
          </button>
          <button className={btn.primary} disabled={!d || saving || !mapOk} onClick={save}>
            {saving ? "A guardar…" : "Guardar"}
          </button>
        </>
      }
    >
      {!d ? (
        <p className="text-sm text-muted">{error ?? "A carregar…"}</p>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-muted">Aparecem na página onde os convidados respondem.</p>
          <label className="block text-xs text-muted">
            Nome do evento
            <input value={d.name} onChange={(e) => set({ name: e.target.value })} className={input} maxLength={200} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-muted">
              Tipo
              <select value={d.type} onChange={(e) => set({ type: e.target.value })} className={`${input} bg-white`}>
                {TYPES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-muted">
              Data e hora (Maputo)
              <input
                type="datetime-local"
                value={toLocalInput(d.starts_at)}
                onChange={(e) => set({ starts_at: fromLocalInput(e.target.value) })}
                className={input}
              />
            </label>
          </div>
          <label className="block text-xs text-muted">
            Local
            <input
              value={d.venue_name ?? ""}
              placeholder="ex.: Jardim Tunduru"
              onChange={(e) => set({ venue_name: e.target.value })}
              className={input}
              maxLength={200}
            />
          </label>
          <label className="block text-xs text-muted">
            Morada
            <input value={d.venue_address ?? ""} onChange={(e) => set({ venue_address: e.target.value })} className={input} maxLength={500} />
          </label>
          <label className="block text-xs text-muted">
            Link do mapa (Google Maps ou OpenStreetMap)
            <input
              value={d.map_url ?? ""}
              placeholder="https://maps.app.goo.gl/…"
              onChange={(e) => set({ map_url: e.target.value })}
              className={`${input} ${mapOk ? "" : "border-red-400"}`}
            />
            {!mapOk && <span className="text-danger">O link tem de começar por https://</span>}
          </label>

          <div className="space-y-2 rounded-lg bg-linen/60 p-3">
            <label className="block text-xs text-muted">
              Responder até (inclusive)
              <input
                type="date"
                value={toDateInput(d.rsvp_deadline)}
                onChange={(e) => set({ rsvp_deadline: endOfDayIso(e.target.value) })}
                className={input}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={d.settings.allow_companions}
                onChange={(e) => setSettings({ allow_companions: e.target.checked, max_companions: e.target.checked ? Math.max(1, d.settings.max_companions) : 0 })}
              />
              Convidados podem trazer acompanhantes
            </label>
            {d.settings.allow_companions && (
              <label className="ml-6 block text-xs text-muted">
                Máximo por convite
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={d.settings.max_companions}
                  onChange={(e) => setSettings({ max_companions: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })}
                  className={`${input} w-24`}
                />
              </label>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={d.settings.ask_dietary} onChange={(e) => setSettings({ ask_dietary: e.target.checked })} />
              Perguntar restrições alimentares
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={d.settings.ask_message} onChange={(e) => setSettings({ ask_message: e.target.checked })} />
              Deixar uma mensagem aos anfitriões
            </label>
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

/** The host's events in the account, to continue one in the editor. */
export function OpenEventDialog({
  currentEventId,
  onOpen,
  onClose,
}: {
  currentEventId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<EventSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    listEvents().then(setEvents, (e: Error) => setError(e.message));
  }, []);

  async function remove(ev: EventSummary) {
    setDeleting(true);
    try {
      await deleteEvent(ev.id);
      setEvents((list) => list?.filter((e) => e.id !== ev.id) ?? null);
      setConfirming(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  if (confirming) {
    return (
      <Modal
        title={`Apagar «${confirming.name}» da conta?`}
        description="As respostas dos convidados também são apagadas, e os links dos convites deixam de funcionar."
        onClose={() => setConfirming(null)}
        footer={
          <>
            <button className={btn.ghost} onClick={() => setConfirming(null)}>
              Cancelar
            </button>
            <button className={`${btn.primary} bg-danger hover:bg-danger/90`} disabled={deleting} onClick={() => void remove(confirming)}>
              {deleting ? "A apagar…" : "Apagar evento"}
            </button>
          </>
        }
      >
        <p className="text-sm text-muted">Esta ação não pode ser desfeita. O convite neste navegador continua aqui, mas deixa de estar ligado à conta.</p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Os meus eventos"
      description={events ? `${events.length} de 2 eventos na sua conta.` : undefined}
      onClose={onClose}
    >
      {error && <p className="mb-3 text-sm text-danger">{error}</p>}
      {!events && !error && <p className="text-sm text-muted">A carregar…</p>}
      {events?.length === 0 && <p className="text-sm text-muted">Ainda não tem eventos guardados na conta.</p>}
      <ul className="space-y-2">
        {events?.map((ev) => (
          <li key={ev.id} className="group flex items-center gap-2 rounded-2xl border border-hairline bg-white p-1.5 pr-2">
            <button
              onClick={() => onOpen(ev.id)}
              disabled={ev.id === currentEventId}
              className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-linen/60 disabled:hover:bg-transparent"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{ev.name}</span>
                <span className="block text-xs text-muted">{ev.starts_at ? formatEventDate(ev.starts_at) : "Sem data"}</span>
              </span>
              <span className={`shrink-0 text-xs ${ev.id === currentEventId ? "font-medium text-wine" : "text-muted"}`}>
                {ev.id === currentEventId ? "Aberto" : "Abrir"}
              </span>
            </button>
            <button
              onClick={() => setConfirming(ev)}
              aria-label={`Apagar ${ev.name}`}
              title="Apagar da conta"
              className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
