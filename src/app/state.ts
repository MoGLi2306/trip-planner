/**
 * The app's in-memory state. Views subscribe and re-render.
 *
 *   trip      the open trip
 *   share     its live-sharing config (null = not shared)
 *   readOnly  a shared trip I can only view
 */
import type { Trip } from '../domain/schema';
import { activeTripId, store, syncStore } from '../data/store';
import type { SyncConfig } from '../sync/engine';

type Listener = () => void;

export interface SyncStatus {
  busy: boolean;
  error: string | null;
}

interface AppState {
  trip: Trip | null;
  share: SyncConfig | null;
  readonly readOnly: boolean;
  sync: SyncStatus;
}

export const state: AppState = {
  trip: null,
  share: null,
  get readOnly() {
    return this.share?.role === 'view';
  },
  sync: { busy: false, error: null },
};

const listeners = new Set<Listener>();
export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function emit(): void {
  listeners.forEach((fn) => fn());
}

/** Set by the sync manager: runs after every local save of a shared trip. */
let afterSave: (() => void) | null = null;
export function onAfterSave(fn: () => void): void {
  afterSave = fn;
}

export async function openTrip(id: string | null): Promise<void> {
  const trips = await store.list();
  state.trip = (id && trips.find((t) => t.id === id)) || trips[0] || null;
  state.share = state.trip ? (await syncStore.get(state.trip.id)) ?? null : null;
  if (state.trip) activeTripId.set(state.trip.id);
  emit();
}

export const loadActiveTrip = () => openTrip(activeTripId.get());

/** Save a local edit of the open trip (refused when read-only). */
export async function saveTrip(trip: Trip): Promise<void> {
  if (state.readOnly) return;
  await store.put(trip);
  activeTripId.set(trip.id);
  if (state.trip?.id !== trip.id) state.share = (await syncStore.get(trip.id)) ?? null;
  state.trip = trip;
  emit();
  if (state.share) afterSave?.();
}

/** Store a trip that came from the cloud (no re-sync triggered). */
export async function storeFromCloud(trip: Trip, cfg: SyncConfig): Promise<void> {
  await store.put(trip);
  await syncStore.put(cfg);
  if (!state.trip || state.trip.id === trip.id) {
    state.trip = trip;
    state.share = cfg;
    activeTripId.set(trip.id);
  }
  emit();
}
