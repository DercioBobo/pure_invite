// The venue's place on a map: a pasted link (Google Maps, OpenStreetMap…) or an address.

/** A link is used as it is; anything else is searched on Google Maps. Empty → "". */
export function mapUrl(input: string | undefined): string {
  const v = (input ?? "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v.replace(/^http:\/\//i, "https://");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v)}`;
}

/** True when the text was pasted as a link (not an address to search). */
export const isLink = (input: string | undefined) => /^https?:\/\//i.test((input ?? "").trim());

/** The venue from the event's settings: its map link, or its name and address to search. */
export function eventMapOf(d: { map_url: string | null; venue_name: string | null; venue_address: string | null }): string {
  return d.map_url?.trim() || [d.venue_name, d.venue_address].map((v) => v?.trim()).filter(Boolean).join(", ");
}
