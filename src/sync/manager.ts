/**
 * Runs sync: the "my devices" library (which trips I have) and the open
 * shared trip. When sharing starts, after each local save (debounced), every
 * minute while the app is visible, when it comes back to the foreground, and
 * when the phone gets signal again.
 */
import { emit, onAfterSave, openTrip, state, storeFromCloud } from '../app/state';
import { libStore, store, syncStore } from '../data/store';
import { syncTrip, type SyncConfig } from './engine';
import { firestore } from './firestore';
import { decodeDeviceLink, decodeInvite, encodeDeviceLink, encodeInvite, newShareKeys, type Role } from './keys';
import { syncLibrary, type LibConfig, type LibEntry, type LibraryHost } from './library';

/** the library config of this device (null = devices not linked) */
let lib: LibConfig | null = null;
export const library = {
  get linked() { return !!lib; },
  get lastSync() { return lib?.lastSync; },
};

let timer: number | undefined;
let running: Promise<void> | null = null;
let again = false;

export async function initSync(): Promise<void> {
  lib = (await libStore.get()) ?? null;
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

/** One sync of the library and the open trip. Concurrent calls coalesce into one more run. */
export async function syncNow(): Promise<void> {
  if (!lib && (!state.share || !state.trip)) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    state.sync = { busy: true, error: null };
    emit();
    try {
      if (lib) await runLibrary();
      const trip = state.trip;
      const share = state.share;
      if (trip && share) {
        const res = await syncTrip(trip, share, firestore);
        if (state.trip !== trip) {
          // edited or switched while syncing: drop this result (nothing is lost:
          // `known` was not advanced, so the next run pulls and pushes again)
          again = true;
        } else {
          await storeFromCloud(res.changed ? res.trip : trip, res.cfg);
        }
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

/** Start sharing a trip (the open one by default): creates keys and uploads it. */
export async function startSharing(tripId = state.trip?.id): Promise<SyncConfig> {
  const trip = tripId ? await store.get(tripId) : undefined;
  if (!trip) throw new Error('אין טיול פתוח');
  const cfg: SyncConfig = { tripId: trip.id, role: 'owner', keys: await newShareKeys(), known: {} };
  const res = await syncTrip(trip, cfg, firestore);
  // only the keys are new: never replace the trip (it may have been edited meanwhile)
  await syncStore.put(res.cfg);
  if (state.trip?.id === trip.id) {
    state.share = res.cfg;
    emit();
  }
  return res.cfg;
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
  schedule(500); // my other devices get it too
  return { name: res.trip.name, role: inv.role };
}

/** Stop syncing this trip on this phone. The local copy stays and becomes a normal trip. */
export async function leaveSharing(): Promise<void> {
  if (!state.share) return;
  await syncStore.remove(state.share.tripId);
  state.share = null;
  emit();
}

/** Delete a trip on this device (and, with devices linked, on all of mine). Shared copies of others stay. */
export async function deleteTrip(id: string): Promise<void> {
  await store.remove(id);
  if (state.trip?.id === id) await openTrip(null);
  state.rev++;
  emit();
  schedule(300);
}

// ---- my devices ------------------------------------------------------------

const entryOf = (cfg: SyncConfig): LibEntry => ({
  role: cfg.role,
  code: encodeInvite(cfg.keys, cfg.role === 'view' ? 'view' : 'edit'),
});

const host: LibraryHost = {
  async localTrips() {
    const m = new Map<string, LibEntry | null>();
    for (const t of await store.list()) {
      const cfg = await syncStore.get(t.id);
      m.set(t.id, cfg ? entryOf(cfg) : null);
    }
    return m;
  },
  async share(id) {
    return entryOf(await startSharing(id));
  },
  async join(id, e) {
    const inv = decodeInvite(e.code);
    if (!inv) return true; // a broken entry: nothing to retry
    try {
      const res = await syncTrip(null, { tripId: id, role: e.role as Role, keys: inv.keys, known: {} }, firestore);
      res.cfg.tripId = res.trip.id;
      await storeFromCloud(res.trip, res.cfg);
      return true;
    } catch {
      return false;
    }
  },
  async remove(id) {
    await store.remove(id);
    if (state.trip?.id === id) await openTrip(null);
  },
};

async function runLibrary(): Promise<void> {
  const res = await syncLibrary(lib!, firestore, host);
  lib = res.cfg;
  await libStore.put(lib);
  if (res.joined || res.removed) state.rev++;
}

/** First device: create the library (uploads every trip on this device, encrypted). */
export async function createLibrary(): Promise<void> {
  lib = { keys: await newShareKeys(), known: {} };
  await libStore.put(lib);
  await syncNow();
  if (state.sync.error) throw new Error(state.sync.error);
}

export function deviceLink(): string {
  if (!lib) throw new Error('המכשירים לא מחוברים');
  return `${location.href.split('#')[0]}#link=${encodeDeviceLink(lib.keys)}`;
}

/** Another device: open a device link → this device gets all my trips. */
export async function linkDevice(code: string): Promise<number> {
  const keys = decodeDeviceLink(code);
  if (!keys) throw new Error('קישור המכשיר פגום');
  if (lib?.keys.dataKey === keys.dataKey) {
    await syncNow();
    return (await store.list()).length;
  }
  lib = { keys, known: {} };
  await libStore.put(lib);
  await syncNow();
  if (state.sync.error) throw new Error(state.sync.error);
  if (!state.trip) await openTrip(null);
  return (await store.list()).length;
}

/** This device stops being one of mine. Its trips stay here; nothing is deleted anywhere. */
export async function unlinkDevice(): Promise<void> {
  lib = null;
  await libStore.remove();
  state.rev++;
  emit();
}
