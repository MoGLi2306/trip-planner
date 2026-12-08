/**
 * The whole trip as one horizontal line: a segment per city, as long as its
 * nights, in the city's color. A ring marks a day (today) when it is inside the
 * trip. With `labels`, each segment is a button that names its city.
 */
import { stopColor } from '../domain/colors';
import { daysBetween } from '../domain/dates';
import type { Trip } from '../domain/schema';
import { esc } from './dom';

export function tripLineHtml(trip: Trip, opts: { at?: string; labels?: boolean } = {}): string {
  const total = daysBetween(trip.startDate, trip.endDate) + 1;
  const stops = trip.stops.slice().sort((a, b) => (a.from < b.from ? -1 : 1));
  if (!stops.length) return '';
  const segs = stops.map((s) => {
    const grow = Math.max(1, daysBetween(s.from, s.to) + 1);
    const style = `--c:${stopColor(trip, s)};flex-grow:${grow}`;
    return opts.labels
      ? `<button class="tline__seg" style="${style}" data-day="${s.from}"><span>${esc(s.name)}</span></button>`
      : `<i class="tline__seg" style="${style}" title="${esc(s.name)}"></i>`;
  }).join('');
  let now = '';
  if (opts.at && opts.at >= trip.startDate && opts.at <= trip.endDate) {
    const pct = ((daysBetween(trip.startDate, opts.at) + 0.5) / total) * 100;
    now = `<span class="tline__now" style="--at:${pct.toFixed(1)}%" aria-hidden="true"></span>`;
  }
  return `<div class="tline ${opts.labels ? 'tline--labels' : ''}">${segs}${now}</div>`;
}
