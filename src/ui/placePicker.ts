/**
 * A place field: type a name, tap 🔍, pick the right result → the pin is
 * exact and marked verified. A name typed without picking is kept without
 * coordinates (it then shows up under "נעצים לתיקון").
 */
import type { Place } from '../domain/schema';
import { geocode } from '../services/geocode';
import { esc } from './dom';
import { icon } from './icons';

export function placeFieldHtml(key: string, label: string, place?: Place): string {
  return `
    <label class="field"><span>${label}</span>
      <div class="place" data-place="${key}">
        <input data-pname value="${esc(place?.name ?? '')}" placeholder="שם המקום" autocomplete="off" />
        <button type="button" class="btn" data-psearch aria-label="חפש במפה">${icon('search', { size: 18 })}</button>
      </div>
      <small class="place__state" data-pstate>${stateText(place)}</small>
      <ul class="results" data-presults></ul>
    </label>`;
}

function stateText(p?: Place): string {
  if (!p?.name) return '';
  if (p.lat == null) return 'בלי נעץ. חפשו כדי למצוא את המקום במפה';
  return p.verified ? `נעץ מאומת${p.address ? `: ${esc(p.address)}` : ''}` : 'נעץ לא מאומת. חפשו כדי לאשר';
}

export interface PlacePicker { get(): Place | undefined }

export function mountPlacePicker(root: HTMLElement, key: string, initial: Place | undefined, countryHint?: () => string | undefined): PlacePicker {
  const box = root.querySelector<HTMLElement>(`[data-place="${key}"]`)!;
  const field = box.parentElement!;
  const input = box.querySelector<HTMLInputElement>('[data-pname]')!;
  const stateEl = field.querySelector<HTMLElement>('[data-pstate]')!;
  const list = field.querySelector<HTMLElement>('[data-presults]')!;
  let place: Place | undefined = initial ? { ...initial } : undefined;

  input.addEventListener('input', () => {
    // a different name is a different place: the old pin no longer applies
    const name = input.value.trim();
    place = name ? { name, verified: false } : undefined;
    stateEl.innerHTML = stateText(place);
  });

  box.querySelector('[data-psearch]')!.addEventListener('click', async () => {
    const q = input.value.trim();
    if (!q) return void input.focus();
    list.innerHTML = '<li class="muted">מחפש…</li>';
    try {
      const cands = await geocode(q, countryHint?.());
      list.innerHTML = cands.length
        ? cands.map((c, i) => `<li><button type="button" data-c="${i}">${esc(c.label)}</button></li>`).join('')
        : '<li class="muted">לא נמצא. נסה שם אחר או כתובת.</li>';
      list.querySelectorAll<HTMLElement>('[data-c]').forEach((b) =>
        b.addEventListener('click', () => {
          const c = cands[Number(b.dataset.c)]!;
          place = { name: q, address: c.label, lat: c.lat, lng: c.lng, verified: true };
          list.innerHTML = '';
          stateEl.innerHTML = stateText(place);
        }));
    } catch {
      list.innerHTML = '<li class="muted">אין חיבור לאינטרנט. נסה שוב כשיש קליטה.</li>';
    }
  });

  return { get: () => place };
}
