/**
 * "מפה": satellite by default, a 3D globe when zoomed out.
 *  - Day chips on top ("כל הימים" / each day) filter the pins, as in Yarigo.
 *  - Basemap switch: לוויין / כהה / בהיר.
 *  - ✈️ "טוס לאורך המסלול": flies from stop to stop in order.
 * Stop pins are numbered in their calendar color; item pins use the type
 * color; unverified pins are hollow, so a guess never looks certain.
 */
import { TYPE_META, stopColor } from '../domain/colors';
import { eachDay, formatDayHe, localToday } from '../domain/dates';
import { itemsOn } from '../domain/queries';
import type { Place, Trip } from '../domain/schema';
import { BASEMAP_LABELS, saveBasemap, savedBasemap, type Basemap } from '../map/basemaps';
import { createGlobe, maplibregl, setRouteLine, type Globe } from '../map/globe';
import { dayChipsHtml } from '../ui/dayChips';
import { esc, onLeave } from '../ui/dom';
import { openItemSheet } from '../ui/itemCard';
import { icon, typeIcon } from '../ui/icons';

let globe: Globe | null = null;
let markers: maplibregl.Marker[] = [];
const stopMarkers = new Map<string, maplibregl.Marker>();
let dayFilter = '';
let flying = false;

const hasCoords = (p?: Place): p is Place & { lat: number; lng: number } => p?.lat != null && p?.lng != null;

export function renderMap(root: HTMLElement, trip: Trip): void {
  const days = eachDay(trip.startDate, trip.endDate);
  if (dayFilter && !days.includes(dayFilter)) dayFilter = '';
  const base = savedBasemap();
  root.innerHTML = `
    <div class="mapwrap">
      <div id="map" class="map"></div>
      <div class="map-top">
        ${dayChipsHtml(trip, days, dayFilter, localToday())}
      </div>
      <div class="map-tools">
        <div class="seg" role="group" aria-label="סוג מפה">
          ${(Object.keys(BASEMAP_LABELS) as Basemap[]).map((b) =>
            `<button data-base="${b}" class="${b === base ? 'is-on' : ''}">${BASEMAP_LABELS[b]}</button>`).join('')}
        </div>
        <button class="fab" id="fly" title="טוס לאורך המסלול" aria-label="טוס לאורך המסלול">${icon('plane')}</button>
      </div>
    </div>`;

  globe = createGlobe(root.querySelector<HTMLElement>('#map')!, base);
  onLeave(() => {
    flying = false;
    globe?.destroy();
    globe = null;
  });
  const map = globe.map;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');
  map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }), 'bottom-left');
  globe.onStyle(() => drawRoute(trip));
  map.once('load', () => draw(trip, true));

  root.querySelectorAll<HTMLElement>('[data-chip]').forEach((el) =>
    el.addEventListener('click', () => {
      dayFilter = el.dataset.chip!;
      root.querySelectorAll('[data-chip]').forEach((c) => c.classList.toggle('is-on', c === el));
      el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      draw(trip, true);
    }));
  root.querySelectorAll<HTMLElement>('[data-base]').forEach((el) =>
    el.addEventListener('click', () => {
      const b = el.dataset.base as Basemap;
      saveBasemap(b);
      globe?.setBasemap(b);
      root.querySelectorAll('[data-base]').forEach((c) => c.classList.toggle('is-on', c === el));
    }));
  root.querySelector('#fly')!.addEventListener('click', () => void flyRoute(trip));
}

function stopsInOrder(trip: Trip) {
  return trip.stops.slice().sort((a, b) => (a.from < b.from ? -1 : 1));
}

function drawRoute(trip: Trip): void {
  if (!globe) return;
  const coords = dayFilter ? [] : stopsInOrder(trip).flatMap((s) => (hasCoords(s.place) ? [[s.place.lng, s.place.lat] as [number, number]] : []));
  setRouteLine(globe.map, coords);
}

function draw(trip: Trip, fit: boolean): void {
  if (!globe) return;
  const map = globe.map;
  markers.forEach((m) => m.remove());
  markers = [];
  stopMarkers.clear();
  const bounds = new maplibregl.LngLatBounds();

  if (!dayFilter) {
    stopsInOrder(trip).forEach((s, i) => {
      if (!hasCoords(s.place)) return;
      const el = document.createElement('div');
      el.className = `pin pin--stop ${s.place.verified ? '' : 'pin--unverified'}`;
      el.style.setProperty('--c', stopColor(trip, s));
      el.textContent = String(i + 1);
      const m = new maplibregl.Marker({ element: el })
        .setLngLat([s.place.lng, s.place.lat])
        .setPopup(new maplibregl.Popup({ offset: 16 }).setHTML(
          `<b>${esc(s.name)}</b><br>${formatDayHe(s.from)} – ${formatDayHe(s.to)}`))
        .addTo(map);
      markers.push(m);
      stopMarkers.set(s.id, m);
      bounds.extend([s.place.lng, s.place.lat]);
    });
  }
  drawRoute(trip);

  const items = dayFilter ? itemsOn(trip, dayFilter) : trip.items;
  for (const it of items) {
    for (const p of [it.place, it.to]) {
      if (!hasCoords(p)) continue;
      if (!dayFilter && it.type === 'stay') continue; // the stop pin covers it
      const el = document.createElement('button');
      el.className = `pin pin--item ${p.verified ? '' : 'pin--unverified'}`;
      el.style.setProperty('--c', TYPE_META[it.type].color);
      el.innerHTML = typeIcon(it.type, 16);
      el.setAttribute('aria-label', `${TYPE_META[it.type].label}: ${it.title}`);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openItemSheet(trip, it.id);
      });
      markers.push(new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map));
      bounds.extend([p.lng, p.lat]);
    }
  }
  if (fit && !bounds.isEmpty()) map.fitBounds(bounds, { padding: { top: 110, bottom: 60, left: 50, right: 50 }, maxZoom: 13, duration: 900 });
}

/** Zoom out to the globe, then visit each stop in order. Any touch cancels. */
async function flyRoute(trip: Trip): Promise<void> {
  if (!globe || flying) return;
  const map = globe.map;
  const stops = stopsInOrder(trip).filter((s) => hasCoords(s.place));
  if (!stops.length) return;
  flying = true;
  const cancel = () => { flying = false; };
  map.once('mousedown', cancel);
  map.once('touchstart', cancel);
  const go = (o: maplibregl.FlyToOptions) =>
    new Promise<void>((res) => { map.once('moveend', () => res()); map.flyTo(o); });
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const first = stops[0]!.place!;
  await go({ center: [first.lng!, first.lat!], zoom: 2, pitch: 0, duration: 1800 });
  for (let i = 0; i < stops.length && flying; i++) {
    const s = stops[i]!;
    await go({ center: [s.place!.lng!, s.place!.lat!], zoom: 8.5, pitch: 45, bearing: -15 + i * 12, speed: 0.7, curve: 1.8 });
    if (!flying) break;
    const m = stopMarkers.get(s.id);
    m?.togglePopup();
    await wait(1600);
    if (m?.getPopup()?.isOpen()) m.togglePopup();
  }
  if (flying) await go({ center: map.getCenter(), zoom: 3, pitch: 0, bearing: 0, duration: 1500 });
  flying = false;
}
