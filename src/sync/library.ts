/**
 * "My devices": the user's library, an encrypted list of all their trips,
 * kept in the cloud so every device of theirs (phone, computer, tablet) has
 * the same trips. No accounts: a device joins by opening a device link once.
 *
 * The library is stored like a shared trip (same Firestore shape, own path):
 * one document per trip, body = the trip's invite (role + code). Each trip
 * itself syncs on its own as a shared trip (engine.ts); the library only says
 * which trips exist and holds their keys.
 *
 * One sync:
 *   1. pull entries newer than what we know
 *        deleted  → remove the trip here
 *        new      → join it here (download it); retried next time on failure
 *   2. every local trip that is not shared yet gets shared (new keys, upload)
 *   3. push entries that changed here; a trip deleted here becomes a tombstone
 * Pure apart from the Transport and the LibraryHost, so it is tested with fakes.
 */
import { hash } from './engine';
import { META, normTs, type Transport, type WriteDoc } from './firestore';
import { openDoc, sealDoc, tripCrypto, type Role, type ShareKeys } from './keys';

export interface LibEntry { role: Role; code: string }

export interface LibConfig {
  keys: ShareKeys;
  known: Record<string, { h: string; u: number }>;
  lastS?: string;
  lastSync?: number;
}

/** What the library needs from the app (IndexedDB + the trip sync). */
export interface LibraryHost {
  /** every local trip: its entry, or null when it is not shared yet */
  localTrips(): Promise<Map<string, LibEntry | null>>;
  share(tripId: string): Promise<LibEntry>;
  /** download a trip from its entry; false when it failed (retry later) */
  join(tripId: string, e: LibEntry): Promise<boolean>;
  remove(tripId: string): Promise<void>;
}

const TOMB = 'deleted';
const RANK: Record<Role, number> = { view: 0, edit: 1, owner: 2 };
export const entryHash = (e: LibEntry) => hash(`${e.role}|${e.code}`);

export async function syncLibrary(cfgIn: LibConfig, t: Transport, host: LibraryHost, now: () => number = Date.now) {
  const cfg: LibConfig = { ...cfgIn, known: { ...cfgIn.known } };
  const tc = await tripCrypto(cfg.keys);
  const local = await host.localTrips();
  let joined = 0;
  let removed = 0;
  let failed = false;

  // 1. pull
  const [meta, docs] = await Promise.all([t.getMeta(tc.path), t.queryItems(tc.path, cfg.lastS)]);
  let maxS = cfg.lastS;
  for (const d of docs) {
    if (d.s && (!maxS || normTs(d.s) > normTs(maxS))) maxS = d.s;
    if (d.u <= (cfg.known[d.id]?.u ?? -1)) continue;
    const body = (await openDoc(tc, d.id, d.u, d.c)) as (LibEntry & { deleted?: boolean }) | null;
    if (!body) continue; // not written by one of my devices
    if (body.deleted) {
      if (local.has(d.id)) {
        await host.remove(d.id);
        local.delete(d.id);
        removed++;
      }
      cfg.known[d.id] = { h: TOMB, u: d.u };
      continue;
    }
    const entry: LibEntry = { role: body.role, code: body.code };
    const mine = local.get(d.id);
    if (mine && RANK[mine.role] > RANK[entry.role]) {
      // this device has more rights (e.g. edit vs view): keep them, push ours
      cfg.known[d.id] = { h: entryHash(entry), u: d.u };
      continue;
    }
    if (!mine || entryHash(mine) !== entryHash(entry)) {
      if (!(await host.join(d.id, entry))) {
        failed = true;
        continue;
      }
      local.set(d.id, entry);
      joined++;
    }
    cfg.known[d.id] = { h: entryHash(entry), u: d.u };
  }
  // a failed join must be pulled again next time
  if (!failed) cfg.lastS = maxS;

  // 2. share what is only on this device
  for (const [id, e] of local) if (!e) local.set(id, await host.share(id));

  // 3. push
  const u = now();
  const writes: WriteDoc[] = [];
  if (!meta && !cfg.known[META]) {
    writes.push({ id: META, u, c: await sealDoc(tc, META, u, { kind: 'library' }) });
    cfg.known[META] = { h: 'library', u };
  }
  for (const [id, e] of local) {
    const h = entryHash(e!);
    if (cfg.known[id]?.h === h) continue;
    writes.push({ id, u, c: await sealDoc(tc, id, u, e) });
    cfg.known[id] = { h, u };
  }
  for (const [id, k] of Object.entries(cfg.known)) {
    if (id === META || k.h === TOMB || local.has(id)) continue;
    writes.push({ id, u, c: await sealDoc(tc, id, u, { deleted: true }) }); // deleted on this device
    cfg.known[id] = { h: TOMB, u };
  }
  if (writes.length) await t.commit(tc.path, writes);

  cfg.lastSync = now();
  return { cfg, joined, removed, pushed: writes.length };
}
