/**
 * Calendar-date math on "YYYY-MM-DD" strings, done in UTC so a device
 * timezone or a daylight-saving change can never shift a day.
 */

const DAY = 86_400_000;

export function toUtc(d: string): number {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, day);
}

export function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  return fromUtc(toUtc(d) + n * DAY);
}

/** Inclusive list of dates from `from` to `to`. */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = toUtc(from); t <= toUtc(to); t += DAY) out.push(fromUtc(t));
  return out;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY);
}

/** Today on the phone's own clock, as a local calendar date. */
export function localToday(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isWithin(d: string, from: string, to: string): boolean {
  return d >= from && d <= to;
}

const WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export function weekday(d: string): string {
  return WEEKDAYS[new Date(toUtc(d)).getUTCDay()] ?? '';
}

/** 0 = Sunday, as in an Israeli calendar. */
export function weekdayIndex(d: string): number {
  return new Date(toUtc(d)).getUTCDay();
}

export function formatDayHe(d: string): string {
  const [, m, day] = d.split('-');
  return `יום ${weekday(d)} ${Number(day)}.${Number(m)}`;
}

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

export function monthTitle(d: string): string {
  const [y, m] = d.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
}

/** "יום ד׳, 3 בפברואר" */
export function formatDayLong(d: string): string {
  const [, m, day] = d.split('-').map(Number) as [number, number, number];
  return `יום ${weekday(d)}, ${day} ב${MONTHS[m - 1]}`;
}

/** "5–10 בפברואר" or "28 בפברואר – 2 במרץ" */
export function formatRange(from: string, to: string): string {
  const [, m1, d1] = from.split('-').map(Number) as [number, number, number];
  const [, m2, d2] = to.split('-').map(Number) as [number, number, number];
  return m1 === m2 ? `${d1}–${d2} ב${MONTHS[m1 - 1]}` : `${d1} ב${MONTHS[m1 - 1]} – ${d2} ב${MONTHS[m2 - 1]}`;
}
