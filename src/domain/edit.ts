/**
 * Editing a trip in the app: new trip, cities (stops), items. Pure functions
 * that return a new Trip; the views save the result. Unit-tested.
 *
 * Two rules keep a hand-edited trip consistent:
 *  - the trip's dates grow to cover every stop and item (never shrink silently);
 *  - an item belongs to the city it happens in: its stopId is re-picked by date
 *    whenever it is missing, points to a removed city, or no longer covers it.
 */
import { isWithin } from './dates';
import { stopOn } from './queries';
import { parseTrip, type Item, type Stop, type Trip } from './schema';

export type EditResult = { ok: true; trip: Trip } | { ok: false; errors: string[] };

const check = (t: Trip): EditResult => parseTrip(t);

export function newTrip(id: string, name: string, startDate: string, endDate: string): EditResult {
  if (!name.trim()) return { ok: false, errors: ['חסר שם לטיול'] };
  if (!startDate || !endDate) return { ok: false, errors: ['חסרים תאריכים'] };
  if (endDate < startDate) return { ok: false, errors: ['תאריך הסיום לפני תאריך ההתחלה'] };
  return check({ schemaVersion: 1, id, name: name.trim(), startDate, endDate, homeCurrency: 'ILS', stops: [], items: [] });
}

/** Name and dates. Dates may only shrink down to what the stops and items need. */
export function editTripInfo(trip: Trip, name: string, startDate: string, endDate: string): EditResult {
  if (!name.trim()) return { ok: false, errors: ['חסר שם לטיול'] };
  if (endDate < startDate) return { ok: false, errors: ['תאריך הסיום לפני תאריך ההתחלה'] };
  const need = span(trip);
  if (need && (startDate > need.from || endDate < need.to)) {
    return { ok: false, errors: [`יש ערים או פריטים בין ${need.from} ל-${need.to}. הזז או מחק אותם קודם.`] };
  }
  return check({ ...trip, name: name.trim(), startDate, endDate });
}

/** The dates used by stops and items (null when there are none). */
function span(trip: Trip): { from: string; to: string } | null {
  const ds = [
    ...trip.stops.flatMap((s) => [s.from, s.to]),
    ...trip.items.flatMap((i) => [i.date, i.endDate ?? i.date]),
  ].sort();
  return ds.length ? { from: ds[0]!, to: ds[ds.length - 1]! } : null;
}

/** Grows the trip's dates to cover every stop and item. */
export function fitDates(trip: Trip): Trip {
  const need = span(trip);
  if (!need) return trip;
  return {
    ...trip,
    startDate: need.from < trip.startDate ? need.from : trip.startDate,
    endDate: need.to > trip.endDate ? need.to : trip.endDate,
  };
}

/** Re-picks the city of every item whose city is missing, removed, or no longer covers its date. */
export function relinkItems(trip: Trip): Trip {
  const byId = new Map(trip.stops.map((s) => [s.id, s]));
  return {
    ...trip,
    items: trip.items.map((it) => {
      const cur = it.stopId ? byId.get(it.stopId) : undefined;
      if (cur && isWithin(it.date, cur.from, cur.to)) return it;
      const next = stopOn(trip, it.date)?.id;
      const { stopId: _old, ...rest } = it;
      return next ? { ...rest, stopId: next } : rest;
    }),
  };
}

const byFrom = (a: Stop, b: Stop) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0);

export function upsertStop(trip: Trip, stop: Stop): EditResult {
  if (!stop.name.trim()) return { ok: false, errors: ['חסר שם לעיר'] };
  if (!stop.country.trim()) return { ok: false, errors: ['חסרה מדינה'] };
  if (stop.to < stop.from) return { ok: false, errors: ['תאריך היציאה לפני תאריך ההגעה'] };
  const stops = trip.stops.some((s) => s.id === stop.id)
    ? trip.stops.map((s) => (s.id === stop.id ? stop : s))
    : [...trip.stops, stop];
  return check(relinkItems(fitDates({ ...trip, stops: stops.sort(byFrom) })));
}

export function removeStop(trip: Trip, id: string): EditResult {
  return check(relinkItems({ ...trip, stops: trip.stops.filter((s) => s.id !== id) }));
}

export function upsertItem(trip: Trip, item: Item): EditResult {
  if (!item.title.trim()) return { ok: false, errors: ['חסרה כותרת'] };
  if (item.endDate && item.endDate < item.date) return { ok: false, errors: ['תאריך הסיום לפני תאריך ההתחלה'] };
  if (item.start && item.end && !item.endDate && item.end < item.start) {
    return { ok: false, errors: ['שעת הסיום לפני שעת ההתחלה'] };
  }
  // a new date may belong to another city: let relink pick it again
  const old = trip.items.find((i) => i.id === item.id);
  const it = old && old.date !== item.date ? { ...item, stopId: undefined } : item;
  const items = old ? trip.items.map((i) => (i.id === item.id ? it : i)) : [...trip.items, it];
  return check(relinkItems(fitDates({ ...trip, items })));
}

export function removeItem(trip: Trip, id: string): Trip {
  return { ...trip, items: trip.items.filter((i) => i.id !== id) };
}

/** The default dates for a new city: right after the last one, until the trip's end. */
export function nextStopDates(trip: Trip): { from: string; to: string } {
  const last = [...trip.stops].sort(byFrom).pop();
  const from = last ? last.to : trip.startDate;
  return { from, to: from > trip.endDate ? from : trip.endDate };
}
