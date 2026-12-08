/**
 * "טיול": everything about the open trip that is not a day.
 *  - name and dates (edit, delete), the cities with their dates and pins;
 *  - live sharing with friends (views/share.ts), my devices (views/devices.ts);
 *  - "נעצים לתיקון": every place without a verified pin, with a search that
 *    offers real map candidates to pick from;
 *  - backup to a file and restore from one.
 */
import { saveTrip, state } from '../app/state';
import { stopColor } from '../domain/colors';
import { formatRange } from '../domain/dates';
import type { Place, Trip } from '../domain/schema';
import { downloadBackup, parseTripText } from '../data/transfer';
import { geocode } from '../services/geocode';
import { esc, openSheet, closeSheet, toast } from '../ui/dom';
import { icon } from '../ui/icons';
import { bindDevicesCard, devicesCardHtml } from './devices';
import { confirmDeleteTrip, openStopForm, openTripForm } from './editors';
import { bindJoinCard, bindShareCard, joinCardHtml, shareCardHtml } from './share';

function stopsCardHtml(trip: Trip, canEdit: boolean): string {
  const stops = [...trip.stops].sort((a, b) => (a.from < b.from ? -1 : 1));
  return `
    <section class="card">
      <h3>ערים (${stops.length})</h3>
      ${stops.length ? '' : '<p class="muted">עוד אין ערים. הוסף את העיר הראשונה: איפה ומתי.</p>'}
      <div class="stops">
        ${stops.map((s, i) => `
          <button class="stop-row" data-stop="${esc(s.id)}" style="--c:${stopColor(trip, s)}" ${canEdit ? '' : 'disabled'}>
            <i>${i + 1}</i>
            <span><b>${esc(s.name)}</b><small>${esc(s.country)}, ${formatRange(s.from, s.to)}</small></span>
            ${s.place?.verified ? '' : icon('nopin', { size: 18, label: 'נעץ לא מאומת' })}
          </button>`).join('')}
      </div>
      ${canEdit ? `<div class="row"><button class="btn btn--primary" id="add-stop">${icon('plus', { size: 18 })}הוסף עיר</button></div>` : ''}
    </section>`;
}

const restoreCardHtml = () => `
  <section class="card">
    <h3>שחזור מגיבוי</h3>
    <div class="row">
      <label class="btn">טען קובץ גיבוי<input type="file" id="file" accept=".json,application/json" hidden></label>
    </div>
    <details class="more">
      <summary>או הדבק טקסט JSON</summary>
      <textarea id="json" rows="5" dir="ltr"></textarea>
      <div class="row"><button class="btn" id="import">שחזר</button></div>
    </details>
    <ul id="errors" class="errors"></ul>
  </section>`;

export function renderTrip(root: HTMLElement, trip: Trip | null): void {
  const canEdit = !!trip && !state.readOnly;
  const pins = canEdit ? unverifiedPlaces(trip) : [];
  root.innerHTML = trip ? `
    <section class="card">
      <h2>${esc(trip.name)}</h2>
      <p class="muted">${formatRange(trip.startDate, trip.endDate)}, ${trip.stops.length} ערים, ${trip.items.length} פריטים</p>
      <div class="row">
        ${canEdit ? `<button class="btn btn--primary" id="edit-trip">${icon('pencil', { size: 18 })}שם ותאריכים</button>` : ''}
        <button class="btn" id="backup">גיבוי לקובץ</button>
        <button class="btn btn--danger" id="delete-trip">מחק טיול</button>
      </div>
    </section>
    ${stopsCardHtml(trip, canEdit)}
    ${shareCardHtml()}
    ${pins.length ? `
    <section class="card">
      <h3>נעצים לתיקון (${pins.length})</h3>
      <p class="muted">מקומות בלי מיקום מאומת. לחץ, בחר את התוצאה הנכונה, והנעץ יסומן כמאומת.</p>
      ${pins.map((p, i) => `<button class="pinfix" data-pin="${i}">${icon('pin', { size: 18 })}${esc(p.label)}${p.place.lat != null ? ' <small>(יש ניחוש)</small>' : ''}</button>`).join('')}
    </section>` : ''}
    ${devicesCardHtml()}
    ${joinCardHtml()}
    ${canEdit ? restoreCardHtml() : ''}` : `
    <section class="card">
      <h2>עוד אין טיול</h2>
      <p class="muted">צור טיול: שם ותאריכים, ואז מוסיפים ערים, טיסות, לינות ופעילויות.</p>
      <div class="row"><button class="btn btn--primary" id="new-trip">${icon('plus', { size: 18 })}טיול חדש</button></div>
    </section>
    ${devicesCardHtml()}
    ${joinCardHtml()}
    ${restoreCardHtml()}`;

  bindJoinCard(root);
  bindDevicesCard(root);
  root.querySelector('#new-trip')?.addEventListener('click', () => openTripForm(null));
  bindRestore(root, trip);
  if (!trip) return;
  root.querySelector('#backup')!.addEventListener('click', () => downloadBackup(trip));
  root.querySelector('#delete-trip')!.addEventListener('click', () => void confirmDeleteTrip(state.trip ?? trip));
  bindShareCard(root);
  if (!canEdit) return;
  root.querySelector('#edit-trip')!.addEventListener('click', () => openTripForm(trip));
  root.querySelector('#add-stop')!.addEventListener('click', () => openStopForm(trip, null));
  root.querySelectorAll<HTMLElement>('[data-stop]').forEach((el) =>
    el.addEventListener('click', () => openStopForm(trip, trip.stops.find((s) => s.id === el.dataset.stop) ?? null)));
  root.querySelectorAll<HTMLElement>('[data-pin]').forEach((el) =>
    el.addEventListener('click', () => fixPin(trip, pins[Number(el.dataset.pin)]!)));
}

function bindRestore(root: HTMLElement, trip: Trip | null): void {
  const showErrors = (errs: string[]) => {
    root.querySelector('#errors')!.innerHTML = errs.slice(0, 15).map((e) => `<li>${esc(e)}</li>`).join('');
  };
  const doImport = async (text: string) => {
    const res = parseTripText(text);
    if (!res.ok) return showErrors(res.errors);
    if (trip && trip.id === res.trip.id && !confirm('לדרוס את הטיול הקיים בגרסה מהגיבוי?')) return;
    await saveTrip(res.trip);
    toast(`שוחזר: ${res.trip.name}`);
    location.hash = '#/calendar';
  };
  root.querySelector('#import')?.addEventListener('click', () =>
    doImport(root.querySelector<HTMLTextAreaElement>('#json')!.value));
  root.querySelector<HTMLInputElement>('#file')?.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) await doImport(await f.text());
  });
}

interface PinTarget {
  label: string;
  place: Place;
  country?: string;
}

/** Collects every place object (by reference) whose pin is not verified. */
function unverifiedPlaces(trip: Trip): PinTarget[] {
  const out: PinTarget[] = [];
  for (const s of trip.stops) {
    // a stop with no place yet gets one so it can be pinned (saved on fix)
    s.place ??= { name: s.name, verified: false };
    if (!s.place.verified) out.push({ label: `${s.name} (עצירה)`, place: s.place, country: s.country });
  }
  for (const it of trip.items) {
    const country = trip.stops.find((s) => s.id === it.stopId)?.country;
    if (it.place && !it.place.verified) out.push({ label: it.title, place: it.place, country });
    if (it.to && !it.to.verified) out.push({ label: `${it.title} → יעד`, place: it.to, country });
  }
  return out;
}

function fixPin(trip: Trip, target: PinTarget): void {
  openSheet(`
    <h2>${esc(target.label)}</h2>
    <input id="q" value="${esc(target.place.address ?? target.place.name)}" />
    <button class="btn btn--primary" id="go">חפש</button>
    <ul id="results" class="results"><li class="muted">מחפש…</li></ul>`, (body) => {
    const search = async () => {
      const q = body.querySelector<HTMLInputElement>('#q')!.value;
      const list = body.querySelector('#results')!;
      list.innerHTML = '<li class="muted">מחפש…</li>';
      try {
        const cands = await geocode(q, target.country);
        list.innerHTML = cands.length
          ? cands.map((c, i) => `<li><button data-c="${i}">${esc(c.label)}</button></li>`).join('')
          : '<li class="muted">לא נמצא. נסה שם אחר או כתובת.</li>';
        list.querySelectorAll<HTMLElement>('[data-c]').forEach((b) =>
          b.addEventListener('click', async () => {
            const c = cands[Number(b.dataset.c)]!;
            Object.assign(target.place, { lat: c.lat, lng: c.lng, address: target.place.address ?? c.label, verified: true });
            await saveTrip(trip);
            closeSheet();
            toast('הנעץ עודכן');
          }));
      } catch {
        list.innerHTML = '<li class="muted">אין חיבור לאינטרנט. נסה שוב כשיש קליטה.</li>';
      }
    };
    body.querySelector('#go')!.addEventListener('click', search);
    void search();
  });
}
