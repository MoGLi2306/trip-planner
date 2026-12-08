/**
 * "היום": the screen you open on the trip. Where I am, the whole trip as a
 * line with today marked, then today's events on the city's line, then
 * tomorrow. Before the trip: a countdown and what is still not booked.
 */
import { stopColor } from '../domain/colors';
import { addDays, daysBetween, formatDayHe, localToday } from '../domain/dates';
import { itemsOn, nowAndNext, phase, stopOn } from '../domain/queries';
import type { Trip } from '../domain/schema';
import { esc } from '../ui/dom';
import { bindItemClicks, routeHtml } from '../ui/itemCard';
import { tripLineHtml } from '../ui/tripLine';

export function renderToday(root: HTMLElement, trip: Trip): void {
  const today = localToday();
  const p = phase(trip, today);
  // Before/after the trip, preview its first day so the screen is never empty.
  const day = p === 'during' ? today : trip.startDate;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const stop = stopOn(trip, day);
  const color = stop ? stopColor(trip, stop) : undefined;
  const tomorrowStop = stopOn(trip, addDays(day, 1));
  const { now: current, next } = p === 'during' ? nowAndNext(trip, today, hhmm) : {};
  const items = itemsOn(trip, day);
  const tomorrow = itemsOn(trip, addDays(day, 1));
  const notBooked = trip.items.filter((i) => !i.booked && i.date >= today && i.type !== 'note');
  const total = daysBetween(trip.startDate, trip.endDate) + 1;

  root.innerHTML = `
    ${p === 'before' ? `<p class="lead">הטיול מתחיל בעוד ${daysBetween(today, trip.startDate)} ימים. כך ייראה היום הראשון:</p>` : ''}
    ${p === 'after' ? '<p class="lead">הטיול הסתיים. כך נראה היום הראשון:</p>' : ''}
    <header class="today-head">
      <h1 class="today-head__stop">${stop ? esc(stop.name) : 'בדרכים'}</h1>
      <p class="today-head__sub">${stop ? `${esc(stop.country)}, ` : ''}${formatDayHe(day)}</p>
      ${tripLineHtml(trip, { at: day })}
      <div class="today-head__count num"><span>יום ${daysBetween(trip.startDate, day) + 1} מתוך ${total}</span><span>${formatDayHe(trip.endDate)}</span></div>
    </header>

    ${current ? `<h2 class="label">עכשיו</h2>${routeHtml([current], color, current)}` : ''}
    ${next ? `<h2 class="label">הבא בתור</h2>${routeHtml([next], color)}` : ''}

    <h2 class="label">${p === 'during' ? 'כל היום' : 'היום הראשון'}</h2>
    ${items.length ? routeHtml(items, color, current) : '<p class="empty">אין כלום ביום הזה.</p>'}

    ${tomorrow.length ? `<h2 class="label">מחר</h2>${routeHtml(tomorrow, tomorrowStop ? stopColor(trip, tomorrowStop) : undefined)}` : ''}

    ${p === 'before' && notBooked.length ? `
      <h2 class="label">עוד לא הוזמן (${notBooked.length})</h2>
      ${routeHtml(notBooked.slice(0, 8))}` : ''}
  `;
  bindItemClicks(root, trip);
}
