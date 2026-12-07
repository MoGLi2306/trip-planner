/**
 * Runs sync for the open shared trip: when sharing starts, after each local
 * save (debounced), every minute while the app is visible, when it comes back
 * to the foreground, and when the phone gets signal again.
 */
import { emit, onAfterSave, state, storeFromCloud } from '../app/state';
import { syncStore } from '../data/store';
import { syncTrip, type SyncConfig } from './engine';
import { firestore } from './firestore';
import { decodeInvite, encodeInvite, newShareKeys } from './keys';

let timer: number | undefined;
let running: Promise<void> | null = null;
let again = false;

export function initSync(): void {
  onAfterSave(() => schedule(1500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void syncNow(); });
  window.addEventListener('online', () => void syncNow());
  setInterval(() => { if (!document.hidden) void syncNow(); }, 60_000);
  void syncNow();
}

function schedule(ms: number): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), ms);
}

/** One sync of the open trip. Concurrent calls coalesce into one more run. */
export async function syncNow(): Promise<void> {
  if (!state.share || !state.trip) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    state.sync = { busy: true, error: null };
    emit();
    try {
      const trip = state.trip!;
      const res = await syncTrip(trip, state.share!, firestore);
      if (state.trip !== trip) {
        // edited or switched while syncing: drop this result (nothing is lost:
        // `known` was not advanced, so the next run pulls and pushes again)
        again = true;
      } else {
        await storeFromCloud(res.changed ? res.trip : trip, res.cfg);
      }
      state.sync = { busy: false, error: null };
    } catch (e) {
      state.sync = { busy: false, error: navigator.onLine === false ? 'אין חיבור לאינטרנט' : (e as Error).message };
    }
    emit();
  })();
  await running;
  running = null;
  if (again) {
    again = false;
    await syncNow();
  }
}

/** Start sharing the open trip: creates keys and uploads it. */
export async function startSharing(): Promise<void> {
  const trip = state.trip;
  if (!trip) throw new Error('אין טיול פתוח');
  const cfg: SyncConfig = { tripId: trip.id, role: 'owner', keys: await newShareKeys(), known: {} };
  const res = await syncTrip(trip, cfg, firestore);
  await storeFromCloud(res.trip, res.cfg);
}

export function inviteLink(role: 'view' | 'edit'): string {
  if (!state.share) throw new Error('הטיול לא משותף');
  return `${location.href.split('#')[0]}#join=${encodeInvite(state.share.keys, role)}`;
}

/** Open an invite link: download the trip and keep it, with the link's role. */
export async function joinFromInvite(code: string): Promise<{ name: string; role: 'view' | 'edit' }> {
  const inv = decodeInvite(code);
  if (!inv) throw new Error('קישור ההזמנה פגום');
  const existing = state.trip?.id && state.share?.keys.dataKey === inv.keys.dataKey ? state.share : null;
  if (existing) {
    // already joined: just refresh (and upgrade view → edit if this link allows it)
    if (inv.role === 'edit' && existing.role === 'view') {
      existing.keys = inv.keys;
      existing.role = 'edit';
    }
    await syncNow();
    return { name: state.trip!.name, role: existing.role === 'view' ? 'view' : 'edit' };
  }
  const res = await syncTrip(null, { tripId: '', role: inv.role, keys: inv.keys, known: {} }, firestore);
  res.cfg.tripId = res.trip.id;
  state.trip = null; // let storeFromCloud make it the open trip
  await storeFromCloud(res.trip, res.cfg);
  return { name: res.trip.name, role: inv.role };
}

/** Stop syncing this trip on this phone. The local copy stays and becomes a normal trip. */
export async function leaveSharing(): Promise<void> {
  if (!state.share) return;
  await syncStore.remove(state.share.tripId);
  state.share = null;
  emit();
}
