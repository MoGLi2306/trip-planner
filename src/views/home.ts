/**
 * "בית": the opening screen. A slowly spinning 3D globe in space with the open
 * trip's route on it, and over it: trip stats and a card per trip.
 * Tap a trip to open it. The globe (MapLibre) loads after the panel, so the
 * screen is usable at once.
 */
import { openTrip, state } from '../app/state';
import { stopColor } from '../domain/colors';
import { daysBetween, formatDayHe, localToday } from '../domain/dates';
import { phase } from '../domain/queries';
import type { Trip } from '../domain/schema';
import { store } from '../data/store';
import { library } from '../sync/manager';
import { esc, onLeave } from '../ui/dom';
import { openDevicesSheet, openPasteSheet } from './devices';
import { openTripForm } from './editors';

function status(t: Trip, today: string): string {
  const p = phase(t, today);
  if (p === 'before') return `מתחיל בעוד ${daysBetween(today, t.startDate)} ימים`;
  if (p === 'during') return `יום ${daysBetween(t.startDate, today) + 1} מתוך ${daysBetween(t.startDate, t.endDate) + 1}`;
  return 'הסתיים';
}

export async function renderHome(root: HTMLElement): Promise<void> {
  const trips = (await store.list()).sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const today = localToday();
  const countries = new Set(trips.flatMap((t) => t.stops.map((s) => s.country)));
  const days = trips.reduce((n, t) => n + daysBetween(t.startDate, t.endDate) + 1, 0);
  const stops = trips.reduce((n, t) => n + t.stops.length, 0);

  root.innerHTML = `
    <div class="home">
      <div id="home-globe" class="home__globe space"></div>
      <section class="home__panel">
        <div class="stats">
          <div><b>${trips.length}</b><span>טיולים</span></div>
          <div><b>${countries.size}</b><span>מדינות</span></div>
          <div><b>${stops}</b><span>עצירות</span></div>
          <div><b>${days}</b><span>ימים</span></div>
        </div>
        <div class="row">
          <button class="btn btn--primary grow" id="new-trip">＋ טיול חדש</button>
          <button class="btn" id="paste">🔗 יש לי קישור</button>
          <button class="btn" id="devices" title="המכשירים שלי">${library.linked ? '📱💻 ✔' : '📱💻'}</button>
        </div>
        <h3 class="label">הטיולים שלי</h3>
        ${trips.length ? trips.map((t) => `
          <button class="tripcard ${t.id === state.trip?.id ? 'is-on' : ''}" data-trip="${esc(t.id)}">
            <span class="tripcard__dots">${t.stops.slice(0, 8).map((s) => `<i style="background:${stopColor(t, s)}"></i>`).join('')}</span>
            <b>${esc(t.name)}</b>
            <small>${formatDayHe(t.startDate)} – ${formatDayHe(t.endDate)}</small>
            <span class="tripcard__status">${status(t, today)}</span>
          </button>`).join('') : '<p class="muted">עוד אין טיולים. צור טיול חדש, או פתח קישור שקיבלת מחבר או מהמכשיר השני שלך.</p>'}
      </section>
    </div>`;

  root.querySelector('#new-trip')!.addEventListener('click', () => openTripForm(null));
  root.querySelector('#paste')!.addEventListener('click', openPasteSheet);
  root.querySelector('#devices')!.addEventListener('click', openDevicesSheet);
  root.querySelectorAll<HTMLElement>('[data-trip]').forEach((el) =>
    el.addEventListener('click', async () => {
      await openTrip(el.dataset.trip!);
      location.hash = '#/today';
    }));

  // the globe, lazily (MapLibre is ~1 MB)
  const holder = root.querySelector<HTMLElement>('#home-globe')!;
  const [{ createGlobe, setRouteLine, maplibregl }, { savedBasemap }] = await Promise.all([
    import('../map/globe'),
    import('../map/basemaps'),
  ]);
  if (!holder.isConnected) return; // navigated away meanwhile
  const trip = state.trip;
  const pts = (trip?.stops ?? [])
    .slice()
    .sort((a, b) => (a.from < b.from ? -1 : 1))
    .flatMap((s) => (s.place?.lat != null && s.place.lng != null ? [{ s, ll: [s.place.lng, s.place.lat] as [number, number] }] : []));
  const center = pts[0]?.ll ?? [-50, -10];
  const g = createGlobe(holder, savedBasemap(), { center: [center[0] + 25, center[1] - 5], zoom: 1.3 });
  g.map.dragRotate.disable();
  g.onStyle(() => setRouteLine(g.map, pts.map((p) => p.ll)));
  pts.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'pin pin--dot';
    el.style.setProperty('--c', stopColor(trip!, p.s));
    el.title = `${i + 1}. ${p.s.name}`;
    new maplibregl.Marker({ element: el }).setLngLat(p.ll).addTo(g.map);
  });
  g.map.once('load', () => g.spin(true));
  onLeave(() => g.destroy());
}
