/**
 * Quick add, as in Yarigo: one line of text becomes an item on a given day.
 *
 *   "ארוחת ערב 20:00"                    → food, 20:00
 *   "סיור בעיר העתיקה 9:30-12:00"         → tour, 09:30–12:00
 *   "טיסה לקוסקו 06:40 @ Lima Airport"    → flight, 06:40, place "Lima Airport"
 *
 * Time: H:MM or HH:MM, optionally a range. Place: anything after "@".
 * Type: guessed from words in the text; default is "activity".
 */
import { stopOn } from './queries';
import type { Item, ItemType, Trip } from './schema';

const TYPE_WORDS: Array<[ItemType, RegExp]> = [
  ['flight', /טיסה|טסים|flight|✈/i],
  ['bus', /אוטובוס|bus/i],
  ['transfer', /הסעה|מונית|שאטל|טרנספר|uber|taxi|רכבת/i],
  ['stay', /מלון|הוסטל|לינה|צ׳ק.?אין|צ'ק.?אין|airbnb|hostel|hotel/i],
  ['tour', /סיור|טור|tour|טרק|trek/i],
  ['food', /ארוח|מסעד|קפה|אוכל|בראנץ|ארוחת|dinner|lunch|breakfast/i],
  ['note', /^(?:הערה|לזכור|להזכיר|todo)\b/i],
];

const pad = (h: string) => h.padStart(2, '0');

export function guessType(text: string): ItemType {
  return TYPE_WORDS.find(([, re]) => re.test(text))?.[0] ?? 'activity';
}

export function parseQuickAdd(text: string, trip: Trip, date: string, newId: () => string): Item | null {
  let rest = text.trim();
  if (!rest) return null;

  let place: string | undefined;
  const at = rest.indexOf('@');
  if (at >= 0) {
    place = rest.slice(at + 1).trim() || undefined;
    rest = rest.slice(0, at).trim();
  }

  let start: string | undefined;
  let end: string | undefined;
  const tm = rest.match(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?:\s*[-–]\s*([01]?\d|2[0-3]):([0-5]\d))?(?=\s|$)/);
  if (tm) {
    start = `${pad(tm[1]!)}:${tm[2]}`;
    if (tm[3]) end = `${pad(tm[3])}:${tm[4]}`;
    rest = (rest.slice(0, tm.index) + rest.slice(tm.index! + tm[0].length)).replace(/\s+/g, ' ').trim();
  }

  const title = rest || place;
  if (!title) return null;
  const type = guessType(text);
  const item: Item = {
    id: newId(),
    type,
    title,
    date,
    booked: false,
    ...(start && { start }),
    ...(end && { end }),
    ...(place && { place: { name: place, verified: false } }),
  };
  const stop = stopOn(trip, date);
  if (stop) item.stopId = stop.id;
  return item;
}

export const randomId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
