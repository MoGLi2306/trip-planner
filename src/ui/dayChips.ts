/** The horizontal row of day buttons ("כל הימים", "יום ד׳ 3.2", …) from Yarigo. */
import { stopColor } from '../domain/colors';
import { weekday } from '../domain/dates';
import { stopOn } from '../domain/queries';
import type { Trip } from '../domain/schema';

export function dayChipsHtml(trip: Trip, days: string[], selected: string, today: string): string {
  const chip = (d: string) => {
    const stop = stopOn(trip, d);
    const [, m, day] = d.split('-');
    return `<button class="chip ${d === selected ? 'is-on' : ''} ${d === today ? 'is-today' : ''}" data-chip="${d}"
      style="--c:${stop ? stopColor(trip, stop) : 'var(--line)'}">יום ${weekday(d)} ${Number(day)}.${Number(m)}</button>`;
  };
  return `<div class="chips" role="tablist">
    <button class="chip ${selected === '' ? 'is-on' : ''}" data-chip="">כל הימים</button>
    ${days.map(chip).join('')}
  </div>`;
}
