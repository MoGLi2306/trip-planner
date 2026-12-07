/**
 * "היום": the screen you open on the trip. Where I sleep tonight, what is now,
 * what is next, and today's list. Before the trip: a countdown and what is
 * still not booked.
 */
import { stopColor } from '../domain/colors';
import { addDays, daysBetween, formatDayHe, localToday } from '../domain/dates';
import { itemsOn, nowAndNext, phase, stopOn } from '../domain/queries';
import type { Trip } from '../domain/schema';
import { esc } from '../ui/dom';
import { bindItemClicks, itemCard } from '../ui/itemCard';

export function renderToday(root: HTMLElement, trip: Trip): void {
  const today = localToday();
  const p = phase(trip, today);
  // Before/after the trip, preview its first day so the screen is never empty.
  const day = p === 'during' ? today : trip.startDate;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const stop = stopOn(trip, day);
  const { now: current, next } = p === 'during' ? nowAndNext(trip, today, hhmm) : {};
  const items = itemsOn(trip, day);
  const tomorrow = itemsOn(trip, addDays(day, 1));
  const notBooked = trip.items.filter((i) => !i.booked && i.date >= today && i.type !== 'note');

  root.innerHTML = `
    ${p === 'before' ? `<div class="banner"><b>הטיול שלכם מתחיל בעוד ${daysBetween(today, trip.startDate)} ימים</b>
      <span>${formatDayHe(trip.startDate)} – ${formatDayHe(trip.endDate)} · ${daysBetween(trip.startDate, trip.endDate) + 1} ימים</span></div>` : ''}
    ${p === 'after' ? `<div class="banner"><b>הטיול הסתיים. מקווים שהיה מדהים 🌎</b></div>` : ''}
    <section class="day-head" style="--c:${stop ? stopColor(trip, stop) : '#64748b'}">
      <div class="day-head__date">${formatDayHe(day)} · יום ${daysBetween(trip.startDate, day) + 1} מתוך ${daysBetween(trip.startDate, trip.endDate) + 1}</div>
      <div class="day-head__stop">${stop ? `📍 ${esc(stop.name)}, ${esc(stop.country)}` : 'בדרכים'}</div>
    </section>

    ${current ? `<h3 class="label">עכשיו</h3>${itemCard(current)}` : ''}
    ${next ? `<h3 class="label">הבא בתור</h3>${itemCard(next)}` : ''}

    <h3 class="label">${p === 'during' ? 'כל היום' : 'היום הראשון'}</h3>
    ${items.length ? items.map(itemCard).join('') : '<p class="empty">אין כלום ביום הזה</p>'}

    ${tomorrow.length ? `<h3 class="label">מחר</h3>${tomorrow.map(itemCard).join('')}` : ''}

    ${p === 'before' && notBooked.length ? `
      <h3 class="label">עוד לא הוזמן (${notBooked.length})</h3>
      ${notBooked.slice(0, 8).map(itemCard).join('')}` : ''}
  `;
  bindItemClicks(root, trip);
}
