/**
 * Turning a place name into coordinates, so pins land on the real place.
 *
 * Uses OpenStreetMap Nominatim (free, no key). Its usage policy allows at most
 * 1 request per second, so lookups are queued. Results are only *candidates*:
 * the user picks the right one and the pin is then marked `verified`.
 * Typed or imported coordinates are often off by kilometers, which is exactly the
 * "not accurate" problem in the old app; never trust them unverified.
 */

export interface GeoCandidate {
  label: string;
  lat: number;
  lng: number;
  kind: string;
}

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
let lastCall = 0;

async function throttle(): Promise<void> {
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

export async function geocode(query: string, countryHint?: string): Promise<GeoCandidate[]> {
  await throttle();
  const q = countryHint ? `${query}, ${countryHint}` : query;
  const url = `${ENDPOINT}?format=jsonv2&limit=5&accept-language=he,en&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`geocode failed: ${res.status}`);
  const rows = (await res.json()) as Array<{ display_name: string; lat: string; lon: string; type: string }>;
  return rows.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon), kind: r.type }));
}

/** A link that opens the place in the phone's maps app (Google Maps / Apple Maps). */
export function navigateUrl(p: { lat?: number; lng?: number; name: string; address?: string }): string {
  const dest = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : `${p.name} ${p.address ?? ''}`.trim();
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}
