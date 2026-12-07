/**
 * Getting a trip in and out of the app:
 *  - JSON text (pasted from ChatGPT, or a backup file)
 * (Live sharing with other people is in src/sync.)
 */
import { parseTrip, type ParseResult, type Trip } from '../domain/schema';

/** Accepts raw JSON or a ```json fenced block, as ChatGPT usually answers. */
export function parseTripText(text: string): ParseResult {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced?.[1] ?? text).trim();
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch (e) {
    return { ok: false, errors: [`זה לא JSON תקין: ${(e as Error).message}`] };
  }
  return parseTrip(data);
}

export function tripToJson(trip: Trip): string {
  return JSON.stringify(trip, null, 2);
}

export function downloadBackup(trip: Trip): void {
  const blob = new Blob([tripToJson(trip)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${trip.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
