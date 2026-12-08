/**
 * App entry: a hash router (#/home, #/today, #/calendar, #/map, #/trip) that renders
 * the current view into <main>, re-rendering when the trip changes.
 * An invite link (#join=<code>) joins a shared trip: see src/sync.
 */
import './styles/app.css';
import { registerSW } from 'virtual:pwa-register';
import { loadActiveTrip, state, subscribe } from './app/state';
import { initSync } from './sync/manager';
import { requestPersistence } from './data/store';
import { $, esc, runLeave, toast } from './ui/dom';
import { initTheme } from './ui/theme';
import { icon, type IconName } from './ui/icons';
import { renderHome } from './views/home';
import { renderToday } from './views/today';
import { renderCalendar } from './views/calendar';
import { renderTrip } from './views/trip';
import { syncStatusText } from './views/share';
import { openPastedLink } from './views/devices';

type Route = 'home' | 'today' | 'calendar' | 'map' | 'trip';
const ROUTES: Route[] = ['home', 'today', 'calendar', 'map', 'trip'];

function currentRoute(): Route {
  const r = location.hash.replace(/^#\/?/, '').split(/[?#=]/)[0] as Route;
  return ROUTES.includes(r) ? r : 'home';
}

/** What a full render depends on. Sync status alone must not re-render:
 *  that would wipe what the user is typing and rebuild the map every minute. */
let rendered = '';
let renderedTrip: unknown = null;
let view0: Route | null = null;
const key = () => `${currentRoute()}|${state.share?.role ?? '-'}|${state.rev}`;

function onStateChange(): void {
  if (state.trip !== renderedTrip || key() !== rendered) render();
  else updateSyncBadge();
}

function updateSyncBadge(): void {
  const badge = $('#sync-badge');
  badge.hidden = !state.share;
  badge.innerHTML = icon(state.sync.busy ? 'sync' : state.sync.error ? 'cloudoff' : 'cloud');
  badge.classList.toggle('is-error', !!state.sync.error);
  badge.title = state.sync.error ?? (state.sync.busy ? 'מסנכרן' : 'מסונכרן');
  badge.setAttribute('aria-label', `שיתוף: ${badge.title}`);
  const line = document.querySelector('#share-status');
  if (line) line.innerHTML = syncStatusText();
}

function render(): void {
  const route = currentRoute();
  const trip = state.trip;
  renderedTrip = trip;
  rendered = key();
  updateSyncBadge();
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((a) =>
    a.classList.toggle('is-active', a.dataset.tab === route));
  $('#trip-title').textContent = trip?.name ?? 'מסלול';
  $('#readonly-badge').hidden = !state.readOnly;

  // fresh container per render: no leftover listeners or maps from the last view
  runLeave();
  const sameView = view0 === route;
  const scrollY = window.scrollY;
  view0 = route;
  const view = $('#view');
  const root = document.createElement('div');
  root.className = `view__inner view--${route}`;
  view.replaceChildren(root);
  // same screen re-rendered after a data change (quick add, sync): stay where the user was
  if (sameView) requestAnimationFrame(() => window.scrollTo(0, scrollY));

  if (route === 'home') return void renderHome(root);
  if (!trip && route !== 'trip') {
    root.innerHTML = `<section class="card"><h2>עוד אין טיול פתוח</h2>
      <p class="muted">בחרו טיול במסך הבית, או <a href="#/trip">צרו טיול חדש</a>.</p></section>`;
    return;
  }
  switch (route) {
    case 'today': return renderToday(root, trip!);
    case 'calendar': return renderCalendar(root, trip!);
    case 'map':
      // MapLibre is ~1 MB: load it only when the map tab is opened
      void import('./views/map').then((m) => m.renderMap(root, trip!));
      return;
    case 'trip': return renderTrip(root, trip);
  }
}

/** #join=<code> (a friend's trip) or #link=<code> (my other device) in the address: open it, then clean the address. */
async function handleJoin(): Promise<void> {
  const m = location.hash.match(/(?:join|link)=[\w.-]+/)?.[0];
  if (!m) return;
  history.replaceState(null, '', '#/home');
  try {
    await openPastedLink(m);
  } catch (e) {
    toast((e as Error).message);
  }
  render();
}

async function boot(): Promise<void> {
  document.querySelectorAll<HTMLElement>('[data-ico]').forEach((el) => (el.outerHTML = icon(el.dataset.ico as IconName, { size: 22 })));
  initTheme();
  await loadActiveTrip();
  subscribe(onStateChange);
  window.addEventListener('hashchange', () => (/join=|link=/.test(location.hash) ? void handleJoin() : render()));
  render();
  await initSync(); // loads the my-devices link before a #link= is handled
  await handleJoin();
  void requestPersistence();
}

registerSW({ immediate: true });
boot().catch((e) => {
  $('#view').innerHTML = `<p class="card">שגיאה בטעינה: ${esc((e as Error).message)}</p>`;
});
