/**
 * The edit forms, each in a bottom sheet:
 *   openTripForm  new trip / name and dates / delete the trip
 *   openStopForm  a city: name, country, dates, exact pin
 *   openItemForm  an item: every field, add or edit
 * All of them go through src/domain/edit.ts, which keeps the trip valid.
 */
import { saveTrip, state } from '../app/state';
import { TYPE_META } from '../domain/colors';
import { typeIcon } from '../ui/icons';
import { formatDayHe } from '../domain/dates';
import { editTripInfo, newTrip, nextStopDates, removeStop, upsertItem, upsertStop, type EditResult } from '../domain/edit';
import { randomId } from '../domain/quickAdd';
import { ITEM_TYPES, type Item, type ItemType, type Stop, type Trip } from '../domain/schema';
import { deleteTrip } from '../sync/manager';
import { closeSheet, esc, openSheet, toast } from '../ui/dom';
import { mountPlacePicker, placeFieldHtml } from '../ui/placePicker';

const latest = (trip: Trip): Trip => (state.trip?.id === trip.id ? state.trip : trip);

function errorsHtml(errs: string[]): string {
  return errs.map((e) => `<li>${esc(e)}</li>`).join('');
}

async function commit(body: HTMLElement, res: EditResult, done: string): Promise<boolean> {
  if (!res.ok) {
    body.querySelector('.errors')!.innerHTML = errorsHtml(res.errors);
    return false;
  }
  await saveTrip(res.trip);
  closeSheet();
  toast(done);
  return true;
}

const val = (body: HTMLElement, name: string) =>
  (body.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value ?? '').trim();

// ---- trip ------------------------------------------------------------------

export function openTripForm(trip: Trip | null): void {
  openSheet(`
    <form class="form" id="f">
      <h2>${trip ? 'פרטי הטיול' : 'טיול חדש'}</h2>
      <label class="field"><span>שם</span><input name="name" value="${esc(trip?.name ?? '')}" placeholder="למשל: דרום אמריקה 2027" required /></label>
      <div class="field-row">
        <label class="field"><span>מתאריך</span><input type="date" name="from" value="${trip?.startDate ?? ''}" required /></label>
        <label class="field"><span>עד תאריך</span><input type="date" name="to" value="${trip?.endDate ?? ''}" required /></label>
      </div>
      <ul class="errors"></ul>
      <div class="row">
        <button class="btn btn--primary grow">${trip ? 'שמור' : 'צור טיול'}</button>
        ${trip ? '<button type="button" class="btn btn--danger" id="del">מחק טיול</button>' : ''}
      </div>
    </form>`, (body) => {
    const form = body.querySelector<HTMLFormElement>('#f')!;
    form.querySelector<HTMLInputElement>('[name="from"]')!.addEventListener('change', (e) => {
      const to = form.querySelector<HTMLInputElement>('[name="to"]')!;
      const from = (e.target as HTMLInputElement).value;
      if (!to.value || to.value < from) to.value = from;
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const [name, from, to] = [val(body, 'name'), val(body, 'from'), val(body, 'to')];
      if (trip) {
        await commit(body, editTripInfo(latest(trip), name, from, to), 'נשמר');
      } else if (await commit(body, newTrip(randomId(), name, from, to), 'הטיול נוצר. עכשיו הוסף ערים')) {
        location.hash = '#/trip';
      }
    });
    body.querySelector('#del')?.addEventListener('click', () => trip && void confirmDeleteTrip(trip));
  });
}

/** Ask, then delete the trip here and on my linked devices. Shared copies of others stay. */
export async function confirmDeleteTrip(trip: Trip): Promise<void> {
  if (!confirm(`למחוק את "${trip.name}"? הוא יימחק מכל המכשירים שלך. מי ששיתפת איתו ישאיר את העותק שלו.`)) return;
  await deleteTrip(trip.id);
  closeSheet();
  toast('הטיול נמחק');
  location.hash = '#/home';
}

// ---- stop (city) -------------------------------------------------------------

export function openStopForm(trip: Trip, stop: Stop | null): void {
  const d = stop ?? { ...nextStopDates(trip), name: '', country: trip.stops.at(-1)?.country ?? '' };
  openSheet(`
    <form class="form" id="f">
      <h2>${stop ? esc(stop.name) : 'עיר חדשה'}</h2>
      <div class="field-row">
        <label class="field"><span>עיר / אזור</span><input name="name" value="${esc(d.name)}" placeholder="קוסקו" required /></label>
        <label class="field"><span>מדינה</span><input name="country" value="${esc(d.country)}" placeholder="פרו" required /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>הגעה</span><input type="date" name="from" value="${d.from}" required /></label>
        <label class="field"><span>עזיבה</span><input type="date" name="to" value="${d.to}" required /></label>
      </div>
      ${placeFieldHtml('stop', 'מיקום במפה', stop?.place)}
      <ul class="errors"></ul>
      <div class="row">
        <button class="btn btn--primary grow">שמור</button>
        ${stop ? '<button type="button" class="btn btn--danger" id="del">מחק עיר</button>' : ''}
      </div>
    </form>`, (body) => {
    const nameEl = body.querySelector<HTMLInputElement>('[name="name"]')!;
    const pname = body.querySelector<HTMLInputElement>('[data-pname]')!;
    // the pin search starts from the city's name
    nameEl.addEventListener('input', () => {
      if (!stop?.place) {
        pname.value = nameEl.value;
        pname.dispatchEvent(new Event('input'));
      }
    });
    const picker = mountPlacePicker(body, 'stop', stop?.place, () => val(body, 'country') || undefined);
    body.querySelector('#f')!.addEventListener('submit', async (e) => {
      e.preventDefault();
      const next: Stop = {
        id: stop?.id ?? randomId(),
        name: val(body, 'name'),
        country: val(body, 'country'),
        from: val(body, 'from'),
        to: val(body, 'to'),
        ...(picker.get() ? { place: picker.get()! } : {}),
        ...(stop?.color ? { color: stop.color } : {}),
      };
      await commit(body, upsertStop(latest(trip), next), 'העיר נשמרה');
    });
    body.querySelector('#del')?.addEventListener('click', async () => {
      if (!stop || !confirm(`למחוק את ${stop.name}? הפריטים שלה נשארים בטיול.`)) return;
      await commit(body, removeStop(latest(trip), stop.id), 'העיר נמחקה');
    });
  });
}

// ---- item --------------------------------------------------------------------

const MOVES: ItemType[] = ['flight', 'bus', 'transfer'];

export function openItemForm(trip: Trip, item: Item | null, date?: string, draft?: Item): void {
  const it: Partial<Item> = item ?? draft ?? { type: 'activity', date: date ?? trip.startDate, booked: false };
  const country = () => trip.stops.find((s) => s.id === it.stopId)?.country;
  openSheet(`
    <form class="form" id="f">
      <h2>${item ? 'עריכה' : `פריט חדש, ${formatDayHe(it.date!)}`}</h2>
      <div class="types" role="radiogroup">
        ${ITEM_TYPES.map((t) => `
          <label class="type-chip" style="--c:${TYPE_META[t].color}">
            <input type="radio" name="type" value="${t}" ${it.type === t ? 'checked' : ''} />
            <span>${typeIcon(t, 16)}${TYPE_META[t].label}</span>
          </label>`).join('')}
      </div>
      <label class="field"><span>כותרת</span><input name="title" value="${esc(it.title ?? '')}" placeholder="למשל: טיסה ללימה" required /></label>
      <div class="field-row">
        <label class="field"><span>תאריך</span><input type="date" name="date" value="${it.date}" required /></label>
        <label class="field"><span>עד תאריך <small>(רשות)</small></span><input type="date" name="endDate" value="${it.endDate ?? ''}" /></label>
      </div>
      <div class="field-row">
        <label class="field"><span>שעה</span><input type="time" name="start" value="${it.start ?? ''}" /></label>
        <label class="field"><span>עד שעה</span><input type="time" name="end" value="${it.end ?? ''}" /></label>
      </div>
      ${placeFieldHtml('place', 'מקום / יציאה מ־', it.place)}
      <div data-move>${placeFieldHtml('to', 'יעד', it.to)}</div>
      <label class="check"><input type="checkbox" name="booked" ${it.booked ? 'checked' : ''} /> הוזמן</label>
      <details class="more" ${it.confirmation || it.link || it.notes || it.cost ? 'open' : ''}>
        <summary>עוד פרטים: קוד הזמנה, קישור, מחיר, הערות</summary>
        <label class="field"><span>קוד הזמנה</span><input name="confirmation" dir="ltr" value="${esc(it.confirmation ?? '')}" /></label>
        <label class="field"><span>קישור להזמנה</span><input name="link" type="url" dir="ltr" value="${esc(it.link ?? '')}" placeholder="https://" /></label>
        <div class="field-row">
          <label class="field"><span>מחיר</span><input name="amount" type="number" min="0" step="any" inputmode="decimal" value="${it.cost?.amount ?? ''}" /></label>
          <label class="field"><span>מטבע</span><input name="currency" dir="ltr" maxlength="3" value="${esc(it.cost?.currency ?? trip.homeCurrency)}" /></label>
        </div>
        <label class="check"><input type="checkbox" name="paid" ${it.cost?.paid ? 'checked' : ''} /> שולם</label>
        <label class="field"><span>הערות</span><textarea name="notes" rows="3">${esc(it.notes ?? '')}</textarea></label>
      </details>
      <ul class="errors"></ul>
      <div class="row"><button class="btn btn--primary grow">${item ? 'שמור' : 'הוסף'}</button></div>
    </form>`, (body) => {
    const form = body.querySelector<HTMLFormElement>('#f')!;
    const typeOf = () => (form.querySelector<HTMLInputElement>('[name="type"]:checked')?.value ?? 'activity') as ItemType;
    const moveBox = body.querySelector<HTMLElement>('[data-move]')!;
    const syncType = () => { moveBox.hidden = !MOVES.includes(typeOf()); };
    form.querySelectorAll('[name="type"]').forEach((r) => r.addEventListener('change', syncType));
    syncType();
    const place = mountPlacePicker(body, 'place', it.place, country);
    const to = mountPlacePicker(body, 'to', it.to, country);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const checked = (n: string) => form.querySelector<HTMLInputElement>(`[name="${n}"]`)!.checked;
      const type = typeOf();
      const [d, endDate, start, end] = [val(body, 'date'), val(body, 'endDate'), val(body, 'start'), val(body, 'end')];
      const amount = val(body, 'amount');
      let link = val(body, 'link');
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      const p = place.get();
      const dest = MOVES.includes(type) ? to.get() : undefined;
      const next: Item = {
        id: item?.id ?? randomId(),
        type,
        title: val(body, 'title'),
        date: d,
        booked: checked('booked'),
        ...(endDate && endDate !== d ? { endDate } : {}),
        ...(start ? { start: start.slice(0, 5) } : {}),
        ...(end ? { end: end.slice(0, 5) } : {}),
        ...(item?.stopId ? { stopId: item.stopId } : {}),
        ...(p ? { place: p } : {}),
        ...(dest ? { to: dest } : {}),
        ...(val(body, 'confirmation') ? { confirmation: val(body, 'confirmation') } : {}),
        ...(link ? { link } : {}),
        ...(val(body, 'notes') ? { notes: val(body, 'notes') } : {}),
        ...(amount ? { cost: { amount: Number(amount), currency: (val(body, 'currency') || trip.homeCurrency).toUpperCase(), paid: checked('paid') } } : {}),
      };
      await commit(body, upsertItem(latest(trip), next), item ? 'נשמר' : `נוסף: ${next.title}`);
    });
  });
}

