/**
 * Two-way sync of one trip. Pure apart from the Transport, so it is tested
 * against an in-memory fake (tests/sync.test.ts).
 *
 * Model: the trip is split into documents: "meta" (everything but items)
 * and one per item. `known` remembers, per document, the content hash and
 * edit time last seen in the cloud. From that:
 *   - dirty   = local content differs from what the cloud had → push it
 *   - newer   = cloud edit time > known                       → take it
 * When both happen to the same document, the local edit wins (it is pushed
 * right after). A view-only member never pushes; the cloud always wins there.
 *
 * Self-healing: a cloud document whose signature is invalid (garbage written
 * by someone without edit rights) is ignored, and an editor writes its own
 * good copy back over it.
 */
import { parseTrip, type Item, type Trip } from '../domain/schema';
import { META, normTs, type RemoteDoc, type Transport, type WriteDoc } from './firestore';
import { openDoc, sealDoc, tripCrypto, type Role, type ShareKeys } from './keys';

export interface SyncConfig {
  tripId: string;
  role: Role;
  keys: ShareKeys;
  known: Record<string, { h: string; u: number }>;
  /** largest server time seen in the item query; next pulls ask only for newer */
  lastS?: string;
  lastSync?: number;
}

export interface SyncResult {
  trip: Trip;
  cfg: SyncConfig;
  /** the trip changed because of the cloud: re-render */
  changed: boolean;
  pushed: number;
}

const TOMB = 'deleted';

/** FNV-1a: change detection only, not security. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

type MetaBody = Omit<Trip, 'items'>;

function splitTrip(trip: Trip | null): { meta: MetaBody | null; items: Map<string, Item> } {
  if (!trip) return { meta: null, items: new Map() };
  const { items, updatedAt: _u, ...meta } = trip;
  return { meta, items: new Map(items.map((i) => [i.id, i])) };
}

function localHashes(parts: ReturnType<typeof splitTrip>): Map<string, string> {
  const m = new Map<string, string>();
  if (parts.meta) m.set(META, hash(JSON.stringify(parts.meta)));
  parts.items.forEach((it, id) => m.set(id, hash(JSON.stringify(it))));
  return m;
}

export async function syncTrip(
  local: Trip | null,
  cfgIn: SyncConfig,
  t: Transport,
  now: () => number = Date.now,
): Promise<SyncResult> {
  const cfg: SyncConfig = { ...cfgIn, known: { ...cfgIn.known } };
  const tc = await tripCrypto(cfg.keys);
  const canWrite = cfg.role !== 'view' && !!tc.signKey;
  const parts = splitTrip(local);

  // 1. what changed here since the last sync
  const dirty = new Set<string>();
  if (canWrite) {
    localHashes(parts).forEach((h, id) => { if (cfg.known[id]?.h !== h) dirty.add(id); });
    for (const [id, k] of Object.entries(cfg.known)) {
      if (id !== META && k.h !== TOMB && !parts.items.has(id)) dirty.add(id); // deleted here
    }
  }

  // 2. pull
  const [meta, items] = await Promise.all([t.getMeta(tc.path), t.queryItems(tc.path, cfg.lastS)]);
  let changed = false;
  const apply = async (d: RemoteDoc) => {
    if (d.s && (!cfg.lastS || normTs(d.s) > normTs(cfg.lastS)) && d.id !== META) cfg.lastS = d.s;
    if (d.u <= (cfg.known[d.id]?.u ?? -1)) return;
    const body = await openDoc(tc, d.id, d.u, d.c);
    if (body == null) {
      // not signed by an editor: never accept; repair it if we hold a good copy
      if (canWrite && (d.id === META ? parts.meta : parts.items.has(d.id))) dirty.add(d.id);
      return;
    }
    if (dirty.has(d.id)) return; // my unsynced edit wins
    if (d.id === META) {
      parts.meta = body as MetaBody;
      cfg.known[META] = { h: hash(JSON.stringify(body)), u: d.u };
    } else if ((body as { deleted?: boolean }).deleted) {
      parts.items.delete(d.id);
      cfg.known[d.id] = { h: TOMB, u: d.u };
    } else {
      parts.items.set(d.id, body as Item);
      cfg.known[d.id] = { h: hash(JSON.stringify(body)), u: d.u };
    }
    changed = true;
  };
  if (meta) await apply({ ...meta, id: META });
  for (const d of items) await apply(d);

  if (!parts.meta) throw new Error('הטיול לא נמצא בענן. ייתכן שהקישור ישן או שגוי.');

  // 3. rebuild + validate (the cloud's content passes the same schema as an import)
  const parsed = parseTrip({ ...parts.meta, items: [...parts.items.values()] });
  if (!parsed.ok) throw new Error(`נתונים לא תקינים בענן: ${parsed.errors[0]}`);
  const trip = parsed.trip;

  // re-hash what we took from the cloud after normalization, so it is not "dirty" next time
  const after = localHashes(splitTrip(trip));
  for (const [id, h] of after) if (!dirty.has(id) && cfg.known[id] && cfg.known[id].h !== TOMB) cfg.known[id].h = h;

  // 4. push
  let pushed = 0;
  if (canWrite && dirty.size) {
    const u = now();
    const writes: WriteDoc[] = [];
    const metaBody = splitTrip(trip).meta;
    for (const id of dirty) {
      const item = trip.items.find((i) => i.id === id);
      const body = id === META ? metaBody : item ?? { deleted: true };
      writes.push({ id, u, c: await sealDoc(tc, id, u, body) });
      cfg.known[id] = { h: after.get(id) ?? TOMB, u };
    }
    await t.commit(tc.path, writes);
    pushed = writes.length;
  }

  cfg.lastSync = now();
  return { trip, cfg, changed, pushed };
}
