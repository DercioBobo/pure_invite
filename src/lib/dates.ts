// Event dates are entered in Maputo time (Africa/Maputo is UTC+2 all year, no daylight saving).
const OFFSET = "+02:00";
const TZ = "Africa/Maputo";

/** ISO timestamp → value for <input type="datetime-local"> in Maputo time. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** <input type="datetime-local"> value (Maputo time) → ISO timestamp, or null when empty. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  return new Date(`${value}:00${OFFSET}`).toISOString();
}

/** Deadline picked as a date: valid until the end of that day in Maputo. */
export function endOfDayIso(date: string): string | null {
  if (!date) return null;
  return new Date(`${date}T23:59:59${OFFSET}`).toISOString();
}

export function toDateInput(iso: string | null): string {
  return toLocalInput(iso).slice(0, 10);
}

/** "sábado, 14 de março de 2027 às 16:00" */
export function formatEventDate(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("pt-PT", { timeZone: TZ, dateStyle: "full", timeStyle: "short" }).format(new Date(iso));
}
