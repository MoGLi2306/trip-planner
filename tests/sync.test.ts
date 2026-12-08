import { describe, expect, it } from 'vitest';
import sample from '../docs/sample-trip.json';
import { parseTrip, type Trip } from '../src/domain/schema';
import { syncTrip, type SyncConfig } from '../src/sync/engine';
import { META, type RemoteDoc, type Transport, type WriteDoc } from '../src/sync/firestore';
import { decodeInvite, encodeInvite, newShareKeys, sealDoc, tripCrypto, type ShareKeys } from '../src/sync/keys';

/** In-memory Firestore with server timestamps, like the real one. */
function fakeCloud() {
  const docs = new Map<string, Map<string, RemoteDoc>>();
  let clock = 0;
  const ts = () => new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString();
  const t: Transport = {
    async getMeta(path) { return docs.get(path)?.get(META) ?? null; },
    async queryItems(path, since) {
      return [...(docs.get(path)?.values() ?? [])].filter((d) => d.id !== META && (!since || d.s! >= since));
    },
    async commit(path, writes: WriteDoc[]) {
      const m = docs.get(path) ?? new Map();
      docs.set(path, m);
      const s = ts();
      writes.forEach((w) => m.set(w.id, { ...w, s }));
    },
  };
  return { t, docs };
}

const base = (): Trip => {
  const r = parseTrip(structuredClone(sample));
  if (!r.ok) throw new Error('sample invalid');
  return r.trip;
};

const cfgFor = (keys: ShareKeys, role: SyncConfig['role'], tripId = 'sample-south-america'): SyncConfig =>
  ({ tripId, role, keys, known: {} });

let tick = 1_000;
const now = () => ++tick;

describe('share links', () => {
  it('round-trips view and edit invites, and a view invite carries no private key', async () => {
    const k = await newShareKeys();
    const v = decodeInvite(encodeInvite(k, 'view'))!;
    const e = decodeInvite(encodeInvite(k, 'edit'))!;
    expect(v.role).toBe('view');
    expect(v.keys.d).toBeUndefined();
    expect(e.keys).toEqual(k);
    expect(decodeInvite('garbage')).toBeNull();
  });
});

describe('sync engine', () => {
  it('owner shares, viewer joins and gets the whole trip', async () => {
    const { t } = fakeCloud();
    const keys = await newShareKeys();
    const owner = await syncTrip(base(), cfgFor(keys, 'owner'), t, now);
    expect(owner.pushed).toBe(base().items.length + 1);

    const viewKeys = decodeInvite(encodeInvite(keys, 'view'))!.keys;
    const viewer = await syncTrip(null, cfgFor(viewKeys, 'view'), t, now);
    expect(viewer.trip.items.length).toBe(base().items.length);
    expect(viewer.trip.stops.map((s) => s.id)).toEqual(base().stops.map((s) => s.id));
    expect(viewer.pushed).toBe(0);
  });

  it('an edit by one editor reaches the other; nothing is re-pushed when idle', async () => {
    const { t } = fakeCloud();
    const keys = await newShareKeys();
    let a = await syncTrip(base(), cfgFor(keys, 'owner'), t, now);
    let b = await syncTrip(null, cfgFor(decodeInvite(encodeInvite(keys, 'edit'))!.keys, 'edit'), t, now);

    // B renames an item and deletes another
    const edited = structuredClone(b.trip);
    edited.items.find((i) => i.id === 'a1')!.title = 'סביצ׳ה — שונה';
    edited.items = edited.items.filter((i) => i.id !== 'n1');
    b = await syncTrip(edited, b.cfg, t, now);
    expect(b.pushed).toBe(2);

    a = await syncTrip(a.trip, a.cfg, t, now);
    expect(a.changed).toBe(true);
    expect(a.trip.items.find((i) => i.id === 'a1')!.title).toBe('סביצ׳ה — שונה');
    expect(a.trip.items.some((i) => i.id === 'n1')).toBe(false);

    const idle = await syncTrip(a.trip, a.cfg, t, now);
    expect(idle.pushed).toBe(0);
    expect(idle.changed).toBe(false);
  });

  it('a viewer cannot write, and its local changes never leave the phone', async () => {
    const { t } = fakeCloud();
    const keys = await newShareKeys();
    await syncTrip(base(), cfgFor(keys, 'owner'), t, now);
    const vk = decodeInvite(encodeInvite(keys, 'view'))!.keys;
    const v = await syncTrip(null, cfgFor(vk, 'view'), t, now);
    const tampered = structuredClone(v.trip);
    tampered.name = 'hacked';
    const r = await syncTrip(tampered, v.cfg, t, now);
    expect(r.pushed).toBe(0);
    await expect(sealDoc(await tripCrypto(vk), META, 1, {})).rejects.toThrow();
  });

  it('ignores a forged document (wrong signing key) and the owner repairs it', async () => {
    const { t, docs } = fakeCloud();
    const keys = await newShareKeys();
    const owner = await syncTrip(base(), cfgFor(keys, 'owner'), t, now);
    const path = (await tripCrypto(keys)).path;

    // an attacker with the view link (dataKey) but their own signing key
    const attacker = { ...(await newShareKeys()), dataKey: keys.dataKey };
    const forged = await sealDoc(await tripCrypto(attacker), 'a1', 99_999, { ...base().items[2], title: 'FORGED' });
    await t.commit(path, [{ id: 'a1', u: 99_999, c: forged }]);

    const viewer = await syncTrip(null, cfgFor(decodeInvite(encodeInvite(keys, 'view'))!.keys, 'view'), t, now);
    expect(viewer.trip.items.find((i) => i.id === 'a1')?.title).not.toBe('FORGED');

    const healed = await syncTrip(owner.trip, owner.cfg, t, now);
    expect(healed.pushed).toBe(1);
    const again = await syncTrip(null, cfgFor(decodeInvite(encodeInvite(keys, 'view'))!.keys, 'view'), t, now);
    expect(again.trip.items.find((i) => i.id === 'a1')?.title).toBe(base().items.find((i) => i.id === 'a1')!.title);
    expect(docs.get(path)!.get('a1')!.u).not.toBe(99_999); // the forged doc was overwritten
  });

  it('reports a missing trip clearly', async () => {
    const { t } = fakeCloud();
    await expect(syncTrip(null, cfgFor(await newShareKeys(), 'view'), t, now)).rejects.toThrow(/לא נמצא/);
  });
});

// ---- my devices (library) ---------------------------------------------------

import { syncLibrary, type LibConfig, type LibEntry, type LibraryHost } from '../src/sync/library';
import { decodeDeviceLink, encodeDeviceLink } from '../src/sync/keys';

/** One device: its trips (id → entry, null = not shared yet). */
function device(trips: Record<string, LibEntry | null>, opts: { failJoin?: boolean } = {}) {
  const local = new Map(Object.entries(trips));
  let shared = 0;
  const host: LibraryHost = {
    async localTrips() { return new Map(local); },
    async share(id) { const e = { role: 'owner' as const, code: `e.code-${id}-${++shared}` }; local.set(id, e); return e; },
    async join(id, e) { if (opts.failJoin) return false; local.set(id, e); return true; },
    async remove(id) { local.delete(id); },
  };
  return { local, host, opts };
}

describe('my devices', () => {
  it('device link round-trips and is not a trip invite', async () => {
    const k = await newShareKeys();
    expect(decodeDeviceLink(encodeDeviceLink(k))).toEqual(k);
    expect(decodeInvite(encodeDeviceLink(k))).toBeNull();
    expect(decodeDeviceLink(encodeInvite(k, 'edit'))).toBeNull();
  });

  it('a second device gets every trip, new trips and deletions flow both ways', async () => {
    const { t } = fakeCloud();
    const keys = await newShareKeys();
    const phone = device({ a: { role: 'owner', code: 'e.a' }, b: null });
    let pc = device({});
    let cp: LibConfig = { keys, known: {} };

    const r1 = await syncLibrary(cp, t, phone.host, now);
    cp = r1.cfg;
    expect(phone.local.get('b')).not.toBeNull(); // shared so other devices can get it
    expect(r1.pushed).toBe(3); // library meta + 2 trips

    let cc: LibConfig = { keys: decodeDeviceLink(encodeDeviceLink(keys))!, known: {} };
    const r2 = await syncLibrary(cc, t, pc.host, now);
    cc = r2.cfg;
    expect([...pc.local.keys()].sort()).toEqual(['a', 'b']);
    expect(r2.pushed).toBe(0);

    // the computer makes a new trip; the phone deletes "a"
    pc.local.set('c', null);
    cc = (await syncLibrary(cc, t, pc.host, now)).cfg;
    phone.local.delete('a');
    cp = (await syncLibrary(cp, t, phone.host, now)).cfg;
    expect(phone.local.has('c')).toBe(true);

    const r3 = await syncLibrary(cc, t, pc.host, now);
    expect(pc.local.has('a')).toBe(false);
    expect(r3.removed).toBe(1);

    // idle: nothing more to push on either side
    expect((await syncLibrary(r3.cfg, t, pc.host, now)).pushed).toBe(0);
    expect((await syncLibrary(cp, t, phone.host, now)).pushed).toBe(0);
    pc = device({}); // (keeps the linter quiet about reassignment)
  });

  it('a failed download is retried next time', async () => {
    const { t } = fakeCloud();
    const keys = await newShareKeys();
    await syncLibrary({ keys, known: {} }, t, device({ a: { role: 'owner', code: 'e.a' } }).host, now);
    const pc = device({}, { failJoin: true });
    const r1 = await syncLibrary({ keys, known: {} }, t, pc.host, now);
    expect(pc.local.size).toBe(0);
    expect(r1.pushed).toBe(0); // a trip that never arrived must not be tombstoned
    pc.opts.failJoin = false;
    await syncLibrary(r1.cfg, t, pc.host, now);
    expect(pc.local.has('a')).toBe(true);
  });

  it('keeps edit rights when another device only has view rights', async () => {
    const { t } = fakeCloud();
    const keys = await newShareKeys();
    const phone = device({ a: { role: 'view', code: 'v.a' } });
    await syncLibrary({ keys, known: {} }, t, phone.host, now);
    const pc = device({ a: { role: 'edit', code: 'e.a' } });
    await syncLibrary({ keys, known: {} }, t, pc.host, now);
    expect(pc.local.get('a')!.role).toBe('edit');
    await syncLibrary({ keys, known: {} }, t, phone.host, now);
    expect(phone.local.get('a')!.role).toBe('edit'); // upgraded from the computer
  });
});
