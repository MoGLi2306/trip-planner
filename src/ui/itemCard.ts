/** How one item looks: a station on the route line in Today and the calendar, and its detail sheet. */
import { TYPE_META } from '../domain/colors';
import { formatDayHe } from '../domain/dates';
import type { Item, Trip } from '../domain/schema';
import { navigateUrl } from '../services/geocode';
import { saveTrip, state } from '../app/state';
import { closeSheet, esc, openSheet, toast } from './dom';
import { icon, typeIcon } from './icons';

function timeRange(it: Item): string {
  if (!it.start) return '';
  return it.end ? `${it.start}–${it.end}` : it.start;
}

/** One event as a station on the route line. Wrap a list of these in `.route` (see routeHtml). */
export function itemCard(it: Item, opts: { now?: boolean } = {}): string {
  const m = TYPE_META[it.type];
  const unpinned = it.place && it.place.lat == null;
  return `
    <button class="item ${opts.now ? 'item--now' : ''}" style="--c:${m.color}" data-item="${esc(it.id)}">
      <span class="item__node" title="${m.label}">${typeIcon(it.type, 18)}</span>
      <span class="item__time">${it.start ? `${it.start}${it.end ? `<small>עד ${it.end}</small>` : ''}` : ''}</span>
      <span class="item__main">
        <span class="item__title">${esc(it.title)}</span>
        ${it.place || it.to ? `<span class="item__meta">${it.place ? esc(it.place.name) : ''}${it.to ? ` ← ${esc(it.to.name)}` : ''}</span>` : ''}
      </span>
      <span class="item__flags">
        ${unpinned ? `<span class="is-warn">${icon('nopin', { size: 16, label: 'אין נעץ' })}</span>` : ''}
        ${it.type === 'note' ? '' : it.booked
          ? `<span class="is-ok">${icon('check', { size: 16, label: 'הוזמן' })}</span>`
          : '<span>לא הוזמן</span>'}
      </span>
    </button>`;
}

/** A list of events on one line, in `color` (the city's) or a quiet gray. */
export function routeHtml(items: Item[], color?: string, now?: Item): string {
  return `<div class="route"${color ? ` style="--route:${color}"` : ''}>${items.map((i) => itemCard(i, { now: i === now })).join('')}</div>`;
}

export function openItemSheet(trip: Trip, id: string): void {
  const it = trip.items.find((i) => i.id === id);
  if (!it) return;
  const m = TYPE_META[it.type];
  const stop = trip.stops.find((s) => s.id === it.stopId);
  openSheet(`
    <div class="detail" style="--c:${m.color}">
      <div class="detail__type">${typeIcon(it.type, 18)}<span>${m.label}${stop ? `, ${esc(stop.name)}` : ''}</span></div>
      <h2>${esc(it.title)}</h2>
      <p class="detail__when">${formatDayHe(it.date)}${it.endDate ? ` עד ${formatDayHe(it.endDate)}` : ''}${timeRange(it) ? `, ${timeRange(it)}` : ''}</p>
      ${it.confirmation ? `<div class="detail__conf"><span>קוד אישור</span><b dir="ltr">${esc(it.confirmation)}</b></div>` : ''}
      ${it.place ? placeBlock('מיקום', it.place) : ''}
      ${it.to ? placeBlock('יעד', it.to) : ''}
      ${it.cost ? `<p class="detail__cost">${icon('wallet', { size: 18 })}<span class="num">${it.cost.amount.toLocaleString('he-IL')} ${esc(it.cost.currency)}</span><span class="muted">${it.cost.paid ? 'שולם' : 'לא שולם'}</span></p>` : ''}
      ${it.notes ? `<p class="detail__notes">${esc(it.notes)}</p>` : ''}
      ${it.link ? `<a class="btn" href="${esc(it.link)}" target="_blank" rel="noopener">${icon('link', { size: 18 })}פתח הזמנה</a>` : ''}
      ${state.readOnly ? '' : `<div class="row">
        <button class="btn btn--primary grow" id="item-edit">${icon('pencil', { size: 18 })}ערוך</button>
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
        ${p.lat == null ? '<small class="warn">אין נעץ מדויק. אפשר לתקן במסך "טיול"</small>' : p.verified ? '' : '<small class="warn">נעץ לא אומת</small>'}
      </div>
      <a class="btn btn--primary" href="${navigateUrl(p)}" target="_blank" rel="noopener">${icon('navigate', { size: 18 })}נווט</a>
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
