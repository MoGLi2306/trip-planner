/**
 * "טיול": getting data in and out, sharing, and fixing pins.
 *  - Paste JSON (from ChatGPT) or load a backup file.
 *  - Live sharing (views/share.ts), backup to a file.
 *  - "נעצים לתיקון": every place without verified coordinates, with a
 *    search that offers real map candidates to pick from.
 */
import { saveTrip, state } from '../app/state';
import type { Place, Trip } from '../domain/schema';
import { downloadBackup, parseTripText } from '../data/transfer';
import { geocode } from '../services/geocode';
import { esc, openSheet, closeSheet, toast } from '../ui/dom';
import { bindJoinCard, bindShareCard, joinCardHtml, shareCardHtml } from './share';

export function renderTrip(root: HTMLElement, trip: Trip | null): void {
  if (state.readOnly && trip) {
    // a shared trip I can only view: sharing status + backup, nothing that edits
    root.innerHTML = `
      <section class="card">
        <h2>${esc(trip.name)}</h2>
        <p class="muted">${trip.stops.length} עצירות · ${trip.items.length} פריטים</p>
        <div class="row"><button class="btn" id="backup">גיבוי לקובץ</button></div>
      </section>
      ${shareCardHtml()}
      ${joinCardHtml()}`;
    root.querySelector('#backup')!.addEventListener('click', () => downloadBackup(trip));
    bindShareCard(root);
    bindJoinCard(root);
    return;
  }

  const pins = trip ? unverifiedPlaces(trip) : [];
  root.innerHTML = `
    ${trip ? `
    <section class="card">
      <h2>${esc(trip.name)}</h2>
      <p class="muted">${trip.stops.length} עצירות · ${trip.items.length} פריטים</p>
      <div class="row">
        <button class="btn" id="backup">גיבוי לקובץ</button>
      </div>
    </section>
    ${shareCardHtml()}
    <section class="card">
      <h3>נעצים לתיקון (${pins.length})</h3>
      ${pins.length ? '<p class="muted">מקומות בלי מיקום מאומת. לחץ, בחר את התוצאה הנכונה, והנעץ יסומן כמאומת.</p>' : '<p class="muted">כל הנעצים מאומתים ✔</p>'}
      ${pins.map((p, i) => `<button class="pinfix" data-pin="${i}">📍 ${esc(p.label)}${p.place.lat != null ? ' <small>(יש ניחוש)</small>' : ''}</button>`).join('')}
    </section>` : '<section class="card"><h2>אין עדיין טיול</h2><p>הדבק JSON מ-ChatGPT או טען קובץ גיבוי.</p></section>'}

    ${joinCardHtml()}

    <section class="card">
      <h3>ייבוא</h3>
      <textarea id="json" rows="6" dir="ltr" placeholder='הדבק כאן את ה-JSON שקיבלת מ-ChatGPT'></textarea>
      <div class="row">
        <button class="btn btn--primary" id="import">ייבא</button>
        <label class="btn">טען קובץ<input type="file" id="file" accept=".json,application/json" hidden></label>
      </div>
      <ul id="errors" class="errors"></ul>
    </section>`;

  const showErrors = (errs: string[]) => {
    root.querySelector('#errors')!.innerHTML = errs.slice(0, 15).map((e) => `<li>${esc(e)}</li>`).join('');
  };
  const doImport = async (text: string) => {
    const res = parseTripText(text);
    if (!res.ok) return showErrors(res.errors);
    if (trip && trip.id === res.trip.id && !confirm('לדרוס את הטיול הקיים בגרסה החדשה?')) return;
    await saveTrip(res.trip);
    toast(`יובא: ${res.trip.items.length} פריטים`);
    location.hash = '#/calendar';
  };

  bindJoinCard(root);
  root.querySelector('#import')!.addEventListener('click', () =>
    doImport(root.querySelector<HTMLTextAreaElement>('#json')!.value));
  root.querySelector<HTMLInputElement>('#file')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) await doImport(await f.text());
  });

  if (!trip) return;
  root.querySelector('#backup')!.addEventListener('click', () => downloadBackup(trip));
  bindShareCard(root);
  root.querySelectorAll<HTMLElement>('[data-pin]').forEach((el) =>
    el.addEventListener('click', () => fixPin(trip, pins[Number(el.dataset.pin)]!)));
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
