/**
 * Where trips are kept: IndexedDB on the phone (works offline).
 *
 *   trips  one record per trip (the Trip itself, exactly as exported)
 *   sync   one record per *shared* trip: role, keys, what the cloud last had.
 *          Kept apart so a backup file never carries the share keys.
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { Trip } from '../domain/schema';
import type { SyncConfig } from '../sync/engine';
import type { LibConfig } from '../sync/library';

export interface TripStore {
  list(): Promise<Trip[]>;
  get(id: string): Promise<Trip | undefined>;
  put(trip: Trip): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB_NAME = 'trip-planner';
const DB_VERSION = 2;

const db: Promise<IDBPDatabase> = openDB(DB_NAME, DB_VERSION, {
  upgrade(d) {
    if (!d.objectStoreNames.contains('trips')) d.createObjectStore('trips', { keyPath: 'id' });
    if (!d.objectStoreNames.contains('sync')) d.createObjectStore('sync', { keyPath: 'tripId' });
  },
});

export const store: TripStore = {
  list: async () => (await db).getAll('trips'),
  get: async (id) => (await db).get('trips', id),
  put: async (trip) => {
    await (await db).put('trips', { ...trip, updatedAt: new Date().toISOString() });
  },
  remove: async (id) => {
    const d = await db;
    await d.delete('trips', id);
    await d.delete('sync', id);
  },
};

export const syncStore = {
  get: async (tripId: string): Promise<SyncConfig | undefined> => (await db).get('sync', tripId),
  put: async (cfg: SyncConfig): Promise<void> => {
    await (await db).put('sync', cfg);
  },
  remove: async (tripId: string): Promise<void> => {
    await (await db).delete('sync', tripId);
  },
};

/** The "my devices" library config, kept in the sync store under a reserved id. */
const LIB_ID = '__library__';
export const libStore = {
  get: async (): Promise<LibConfig | undefined> => {
    const r = (await (await db).get('sync', LIB_ID)) as (LibConfig & { tripId: string }) | undefined;
    if (!r) return undefined;
    const { tripId: _id, ...cfg } = r;
    return cfg;
  },
  put: async (cfg: LibConfig): Promise<void> => {
    await (await db).put('sync', { ...cfg, tripId: LIB_ID });
  },
  remove: async (): Promise<void> => {
    await (await db).delete('sync', LIB_ID);
  },
};

const ACTIVE_KEY = 'trip-planner.activeTripId';
export const activeTripId = {
  get: () => localStorage.getItem(ACTIVE_KEY),
  set: (id: string) => localStorage.setItem(ACTIVE_KEY, id),
};

/** Ask the browser not to evict our data when the phone is low on space. */
export async function requestPersistence(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false;
}
