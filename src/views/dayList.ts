/**
 * The whole trip as one list of days (Yarigo's plan view):
 *  - each day: header, its items, a warning when there's nowhere to sleep,
 *    and a quick-add line ("ארוחת ערב 20:00") for editors;
 *  - 2+ consecutive empty days fold into one row that opens on tap.
 */
import { saveTrip, state } from '../app/state';
import { stopColor } from '../domain/colors';
import { daysBetween, eachDay, formatDayLong, formatRange, localToday } from '../domain/dates';
import { emptyRuns, itemsOn, nightsWithoutStay, stopOn } from '../domain/queries';
import { parseQuickAdd, randomId } from '../domain/quickAdd';
import type { Trip } from '../domain/schema';
import { esc, toast } from '../ui/dom';
import { itemCard } from '../ui/itemCard';
import { icon } from '../ui/icons';
import { openItemForm } from './editors';

const opened = new Set<string>(); // empty runs the user unfolded
let jumpedToToday = false; // scroll to today once per app start, not after every edit

function dayHtml(trip: Trip, d: string, gaps: Set<string>, canEdit: boolean, today: string): string {
  const stop = stopOn(trip, d);
  const items = itemsOn(trip, d);
  const arrive = !!stop && stop.from === d;
  return `
    <section class="dl-day ${d === today ? 'is-today' : ''} ${arrive ? 'is-arrive' : ''}" id="day-${d}" style="--c:${stop ? stopColor(trip, stop) : 'var(--line)'}">
      <header class="dl-day__head">
        <div><b>${formatDayLong(d)}</b><span class="num">יום ${daysBetween(trip.startDate, d) + 1}</span></div>
      </header>
      ${arrive ? `<h3 class="dl-city">${esc(stop.name)}</h3>` : ''}
      ${gaps.has(d) ? '<p class="dl-warn">לא תוכנן מקום לינה ללילה הזה</p>' : ''}
      ${items.map((i) => itemCard(i)).join('')}
      ${canEdit ? `
        <form class="quickadd" data-date="${d}">
          ${icon('plus', { size: 18 })}
          <input name="q" placeholder='הוסיפו, למשל "ארוחת ערב 20:00" או "סיור 9:00 @ מקום"' autocomplete="off" />
          <button type="button" class="quickadd__more" data-full="${d}" aria-label="הוספה עם כל הפרטים">פרטים</button>
        </form>` : ''}
    </section>`;
}

export function renderDayList(root: HTMLElement, trip: Trip): void {
  const days = eachDay(trip.startDate, trip.endDate);
  const gaps = new Set(nightsWithoutStay(trip, days));
  const canEdit = !state.readOnly;
  const today = localToday();

  root.innerHTML = emptyRuns(trip, days)
    .map((r) => {
      if (r.kind === 'day') return dayHtml(trip, r.date, gaps, canEdit, today);
      const key = `${r.from}|${r.to}`;
      if (opened.has(key)) return eachDay(r.from, r.to).map((d) => dayHtml(trip, d, gaps, canEdit, today)).join('');
      return `<button class="dl-empty" data-run="${key}">
          <span>${formatRange(r.from, r.to)}</span><small>${r.count} ימים ריקים. הקישו כדי לפתוח</small>${icon('down', { size: 18 })}
        </button>`;
    })
    .join('');

  root.querySelectorAll<HTMLElement>('[data-run]').forEach((el) =>
    el.addEventListener('click', () => {
      opened.add(el.dataset.run!);
      renderDayList(root, trip);
    }));

  root.querySelectorAll<HTMLFormElement>('form.quickadd').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = form.elements.namedItem('q') as HTMLInputElement;
      const item = parseQuickAdd(input.value, trip, form.dataset.date!, randomId);
      if (!item) return;
      const cur = state.trip ?? trip; // the latest version, in case a sync landed meanwhile
      await saveTrip({ ...cur, items: [...cur.items, item] });
      toast(`נוסף: ${item.title}${item.start ? ` ב-${item.start}` : ''}`);
    }));

  root.querySelectorAll<HTMLElement>('[data-full]').forEach((b) =>
    b.addEventListener('click', () => {
      const text = (b.parentElement!.querySelector('input') as HTMLInputElement).value;
      const cur = state.trip ?? trip;
      // start from what was typed, if anything
      const draft = text.trim() ? parseQuickAdd(text, cur, b.dataset.full!, randomId) : null;
      openItemForm(cur, null, b.dataset.full!, draft ?? undefined);
    }));

  // open on today when the trip is on (only the first time: not after a quick add)
  if (!jumpedToToday && days.includes(today)) {
    jumpedToToday = true;
    root.querySelector(`#day-${today}`)?.scrollIntoView({ block: 'start' });
  }
}
