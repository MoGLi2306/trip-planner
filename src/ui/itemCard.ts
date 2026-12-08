/** How one item looks: the same card in Today, the calendar day and the map popup. */
import { TYPE_META } from '../domain/colors';
import { formatDayHe } from '../domain/dates';
import type { Item, Trip } from '../domain/schema';
import { navigateUrl } from '../services/geocode';
import { saveTrip, state } from '../app/state';
import { closeSheet, esc, openSheet, toast } from './dom';

function timeRange(it: Item): string {
  if (!it.start) return '';
  return it.end ? `${it.start}–${it.end}` : it.start;
}

export function itemCard(it: Item): string {
  const m = TYPE_META[it.type];
  const unpinned = it.place && it.place.lat == null;
  return `
    <button class="item" style="--c:${m.color}" data-item="${esc(it.id)}">
      <span class="item__icon">${m.icon}</span>
      <span class="item__main">
        <span class="item__title">${esc(it.title)}</span>
        <span class="item__meta">
          ${timeRange(it) ? `<b>${timeRange(it)}</b>` : ''}
          ${it.place ? esc(it.place.name) : ''}
          ${it.to ? ` ← ${esc(it.to.name)}` : ''}
        </span>
      </span>
      <span class="item__flags">
        ${it.booked ? '<span class="pill pill--ok">הוזמן</span>' : '<span class="pill">לא הוזמן</span>'}
        ${unpinned ? '<span class="pill pill--warn">📍?</span>' : ''}
      </span>
    </button>`;
}

export function openItemSheet(trip: Trip, id: string): void {
  const it = trip.items.find((i) => i.id === id);
  if (!it) return;
  const m = TYPE_META[it.type];
  const stop = trip.stops.find((s) => s.id === it.stopId);
  openSheet(`
    <div class="detail" style="--c:${m.color}">
      <div class="detail__type">${m.icon} ${m.label}${stop ? ` · ${esc(stop.name)}` : ''}</div>
      <h2>${esc(it.title)}</h2>
      <p class="detail__when">${formatDayHe(it.date)}${it.endDate ? ` – ${formatDayHe(it.endDate)}` : ''}
        ${timeRange(it) ? ` · ${timeRange(it)}` : ''}</p>
      ${it.confirmation ? `<div class="detail__conf"><span>קוד אישור</span><b dir="ltr">${esc(it.confirmation)}</b></div>` : ''}
      ${it.place ? placeBlock('מיקום', it.place) : ''}
      ${it.to ? placeBlock('יעד', it.to) : ''}
      ${it.cost ? `<p>💰 ${it.cost.amount.toLocaleString('he-IL')} ${esc(it.cost.currency)} ${it.cost.paid ? '(שולם)' : '(לא שולם)'}</p>` : ''}
      ${it.notes ? `<p class="detail__notes">${esc(it.notes)}</p>` : ''}
      ${it.link ? `<a class="btn" href="${esc(it.link)}" target="_blank" rel="noopener">פתח הזמנה</a>` : ''}
      ${state.readOnly ? '' : `<div class="row">
        <button class="btn btn--primary grow" id="item-edit">✏️ ערוך</button>
        <button class="btn btn--danger" id="item-del">מחק</button>
      </div>`}
    </div>`, (body) => {
    body.querySelector('#item-edit')?.addEventListener('click', () => {
      const cur = state.trip ?? trip;
      const fresh = cur.items.find((i) => i.id === it.id);
      if (fresh) void import('../views/editors').then((m) => m.openItemForm(cur, fresh));
    });
    body.querySelector('#item-del')?.addEventListener('click', async () => {
      if (!confirm(`למחוק את "${it.title}"?`)) return;
      const cur = state.trip ?? trip; // the latest version, in case a sync landed meanwhile
      await saveTrip({ ...cur, items: cur.items.filter((i) => i.id !== it.id) });
      closeSheet();
      toast('נמחק');
    });
  });
}

function placeBlock(label: string, p: NonNullable<Item['place']>): string {
  return `
    <div class="detail__place">
      <div><span>${label}</span><b>${esc(p.name)}</b>${p.address ? `<small>${esc(p.address)}</small>` : ''}
        ${p.lat == null ? '<small class="warn">אין נעץ מדויק — תקן במסך "טיול"</small>' : p.verified ? '' : '<small class="warn">נעץ לא אומת</small>'}
      </div>
      <a class="btn btn--primary" href="${navigateUrl(p)}" target="_blank" rel="noopener">נווט</a>
    </div>`;
}

/**
 * Delegated click: any [data-item] inside root opens its sheet.
 * Assigned (not added) so re-rendering the same root never stacks handlers.
 */
export function bindItemClicks(root: HTMLElement, trip: Trip): void {
  root.onclick = (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
    if (el) openItemSheet(trip, el.dataset.item!);
  };
}
