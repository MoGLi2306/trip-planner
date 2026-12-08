/**
 * "יומן": two modes, remembered.
 *  - רשימה: every day in order, empty days folded, quick add (views/dayList.ts)
 *  - חודש: the whole trip at a glance:
 *  - A strip at the top: every stop as a colored band, sized by its nights.
 *  - Month grids: each day tinted in its stop's color, with a colored dot per
 *    item type, so flights / stays / tours are visible without opening a day.
 *  - Tap a day: its full agenda below the grid.
 */
import { TYPE_META, stopColor } from '../domain/colors';
import { daysBetween, eachDay, formatDayHe, localToday, monthTitle, weekdayIndex } from '../domain/dates';
import { itemsOn, nightsWithoutStay, stopOn } from '../domain/queries';
import { ITEM_TYPES, type Trip } from '../domain/schema';
import { esc } from '../ui/dom';
import { bindItemClicks, itemCard } from '../ui/itemCard';
import { renderDayList } from './dayList';
import { openItemForm } from './editors';
import { state } from '../app/state';

type Mode = 'list' | 'month';
const MODE_KEY = 'trip-planner.calendarMode';

let selected: string | null = null;

function renderMonth(root: HTMLElement, trip: Trip): void {
  const days = eachDay(trip.startDate, trip.endDate);
  const today = localToday();
  if (!selected || !days.includes(selected)) selected = days.includes(today) ? today : days[0]!;
  const gaps = new Set(nightsWithoutStay(trip, days));
  const total = days.length;

  const strip = trip.stops
    .slice()
    .sort((a, b) => (a.from < b.from ? -1 : 1))
    .map((s) => {
      const w = ((daysBetween(s.from, s.to) + 1) / total) * 100;
      return `<button class="strip__seg" style="--c:${stopColor(trip, s)};flex-basis:${w}%" data-day="${s.from}" title="${esc(s.name)}">
        <span>${esc(s.name)}</span></button>`;
    })
    .join('');

  // group days by month
  const months = new Map<string, string[]>();
  for (const d of days) {
    const key = d.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), d]);
  }

  const grids = [...months.values()]
    .map((mdays) => {
      const lead = weekdayIndex(mdays[0]!);
      const cells = mdays
        .map((d) => {
          const stop = stopOn(trip, d);
          const types = new Set(itemsOn(trip, d).map((i) => i.type));
          const dots = ITEM_TYPES.filter((t) => types.has(t) && t !== 'stay')
            .map((t) => `<i style="background:${TYPE_META[t].color}"></i>`)
            .join('');
          const isStart = stop && stop.from === d;
          return `<button class="cal__day ${d === selected ? 'is-sel' : ''} ${d === today ? 'is-today' : ''}"
              style="--c:${stop ? stopColor(trip, stop) : 'transparent'}" data-day="${d}">
            <span class="cal__num">${Number(d.slice(8))}</span>
            ${isStart ? `<span class="cal__stop">${esc(stop.name)}</span>` : ''}
            ${gaps.has(d) ? '<span class="cal__gap" title="אין לינה">!</span>' : ''}
            <span class="cal__dots">${dots}</span>
          </button>`;
        })
        .join('');
      return `<section class="cal">
        <h3 class="cal__title">${monthTitle(mdays[0]!)}</h3>
        <div class="cal__grid">
          ${['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'].map((w) => `<span class="cal__wd">${w}</span>`).join('')}
          ${'<span></span>'.repeat(lead)}${cells}
        </div>
      </section>`;
    })
    .join('');

  const legend = ITEM_TYPES.filter((t) => t !== 'stay')
    .map((t) => `<span><i style="background:${TYPE_META[t].color}"></i>${TYPE_META[t].label}</span>`)
    .join('');

  const items = itemsOn(trip, selected);
  const stop = stopOn(trip, selected);

  root.innerHTML = `
    <div class="strip">${strip}</div>
    ${grids}
    <div class="legend">${legend}${gaps.size ? '<span><b class="cal__gap">!</b>לילה בלי לינה</span>' : ''}</div>
    <section class="agenda" style="--c:${stop ? stopColor(trip, stop) : '#64748b'}">
      <h3 class="agenda__title">${formatDayHe(selected)}${stop ? ` · ${esc(stop.name)}` : ''}</h3>
      ${items.length ? items.map(itemCard).join('') : '<p class="empty">יום פנוי</p>'}
      ${state.readOnly ? '' : '<button class="btn btn--primary" id="agenda-add">＋ הוסף ליום הזה</button>'}
    </section>`;
  root.querySelector('#agenda-add')?.addEventListener('click', () => openItemForm(state.trip ?? trip, null, selected ?? undefined));

  root.querySelectorAll<HTMLElement>('[data-day]').forEach((el) =>
    el.addEventListener('click', () => {
      selected = el.dataset.day!;
      renderMonth(root, trip);
      root.querySelector('.agenda')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }),
  );
  bindItemClicks(root, trip);
}

export function renderCalendar(root: HTMLElement, trip: Trip): void {
  const mode: Mode = localStorage.getItem(MODE_KEY) === 'month' ? 'month' : 'list';
  root.innerHTML = `
    <div class="seg seg--wide" role="group" aria-label="תצוגה">
      <button data-mode="list" class="${mode === 'list' ? 'is-on' : ''}">רשימה</button>
      <button data-mode="month" class="${mode === 'month' ? 'is-on' : ''}">חודש</button>
    </div>
    <div class="cal-body"></div>`;
  const body = root.querySelector<HTMLElement>('.cal-body')!;
  if (mode === 'list') {
    renderDayList(body, trip);
    bindItemClicks(body, trip);
  } else renderMonth(body, trip);
  root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      localStorage.setItem(MODE_KEY, b.dataset.mode!);
      renderCalendar(root, trip);
    }));
}
