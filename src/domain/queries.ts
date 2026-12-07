/** Read-only questions the views ask about a trip. Pure functions, unit-tested. */
import { isWithin } from './dates';
import type { Item, Stop, Trip } from './schema';

/** The stop you sleep in on date d (the latest one starting on or before d). */
export function stopOn(trip: Trip, d: string): Stop | undefined {
  const matches = trip.stops.filter((s) => isWithin(d, s.from, s.to));
  return matches.sort((a, b) => (a.from < b.from ? 1 : -1))[0];
}

/** Every item happening on date d, multi-day items included, sorted by time. */
export function itemsOn(trip: Trip, d: string): Item[] {
  return trip.items
    .filter((it) => isWithin(d, it.date, it.endDate ?? it.date))
    .sort(compareItems);
}

export function compareItems(a: Item, b: Item): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  // untimed items (a hotel night, a note) go last within a day
  const ta = a.start ?? '99:99';
  const tb = b.start ?? '99:99';
  return ta < tb ? -1 : ta > tb ? 1 : 0;
}

/**
 * On a trip day: the item happening now (if any) and the next one with a time.
 * `nowHHMM` is the phone's local time, which on the trip is the local time.
 */
export function nowAndNext(
  trip: Trip,
  today: string,
  nowHHMM: string,
): { now?: Item; next?: Item } {
  const todays = itemsOn(trip, today).filter((i) => i.start && i.date === today);
  const now = todays.find((i) => i.start! <= nowHHMM && (i.end ?? i.start!) >= nowHHMM);
  const next = todays.find((i) => i.start! > nowHHMM);
  if (next) return { now, next };
  const later = trip.items
    .filter((i) => i.date > today && i.start)
    .sort(compareItems)[0];
  return { now, next: later };
}

export type TripPhase = 'before' | 'during' | 'after';

export function phase(trip: Trip, today: string): TripPhase {
  if (today < trip.startDate) return 'before';
  if (today > trip.endDate) return 'after';
  return 'during';
}

/** Items and stops that still lack coordinates: the "fix the pins" to-do list. */
export function missingPins(trip: Trip): string[] {
  const out: string[] = [];
  for (const s of trip.stops) if (s.place?.lat == null) out.push(`עצירה: ${s.name}`);
  for (const i of trip.items) {
    if (i.place && i.place.lat == null) out.push(`${i.title}`);
  }
  return out;
}

/** Days of the trip with nowhere to sleep: a gap the planner should show loudly. */
export function nightsWithoutStay(trip: Trip, days: string[]): string[] {
  const stays = trip.items.filter((i) => i.type === 'stay');
  // the last day is the flight home: no night needed
  return days.slice(0, -1).filter(
    (d) => !stays.some((s) => isWithin(d, s.date, s.endDate ?? s.date)),
  );
}

export type DayRun =
  | { kind: 'day'; date: string }
  | { kind: 'empty'; from: string; to: string; count: number };

/**
 * The day list, with 2+ consecutive days that have no items folded into one
 * row ("5–10 בפברואר · 6 ימים ריקים"), as in Yarigo.
 */
export function emptyRuns(trip: Trip, days: string[]): DayRun[] {
  const out: DayRun[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 2) out.push({ kind: 'empty', from: run[0]!, to: run[run.length - 1]!, count: run.length });
    else run.forEach((d) => out.push({ kind: 'day', date: d }));
    run = [];
  };
  for (const d of days) {
    if (itemsOn(trip, d).length === 0) run.push(d);
    else {
      flush();
      out.push({ kind: 'day', date: d });
    }
  }
  flush();
  return out;
}
