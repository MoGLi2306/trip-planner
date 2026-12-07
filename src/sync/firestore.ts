/**
 * Firestore over REST (no SDK, as in travel-wallet). Same project and the
 * same document shape the existing rules accept:
 *
 *   trips/{path}          meta doc  { c: ciphertext, u: edit time, s: server time }
 *   trips/{path}/x/{id}   one doc per item, same fields
 *
 * The rules do not allow deletes, so a removed item is written as a signed
 * tombstone. `path` uses its own prefix ("tp-path:"), so it can never collide
 * with a travel-wallet trip.
 */
import { FIREBASE } from '../config';

export interface RemoteDoc { id: string; c: string; u: number; s?: string }
export interface WriteDoc { id: string; c: string; u: number }

/** The engine only needs these three calls; tests pass an in-memory fake. */
export interface Transport {
  getMeta(path: string): Promise<RemoteDoc | null>;
  /** item docs whose server time is >= since (all when since is undefined) */
  queryItems(path: string, since?: string): Promise<RemoteDoc[]>;
  commit(path: string, writes: WriteDoc[]): Promise<void>;
}

const base = () => `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents`;
const docName = (p: string) => `projects/${FIREBASE.projectId}/databases/(default)/documents/${p}`;

async function req<T>(method: string, url: string, body?: unknown): Promise<T | null> {
  const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(FIREBASE.apiKey)}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404) return null;
  if (!r.ok) {
    let m = '';
    try { m = ((await r.json()) as { error: { message: string } }).error.message; } catch { /* no body */ }
    throw new Error(`${r.status} ${m}`);
  }
  return (r.status === 204 ? {} : await r.json()) as T;
}

interface FsDoc {
  name: string;
  fields?: { c?: { stringValue: string }; u?: { integerValue: string }; s?: { timestampValue: string } };
}

function toRemote(d: FsDoc): RemoteDoc | null {
  if (!d.fields?.c || !d.fields.u) return null;
  return { id: d.name.split('/').pop()!, c: d.fields.c.stringValue, u: Number(d.fields.u.integerValue), s: d.fields.s?.timestampValue };
}

export const firestore: Transport = {
  async getMeta(path) {
    const d = await req<FsDoc>('GET', `${base()}/trips/${path}`);
    return d ? toRemote(d) : null;
  },

  async queryItems(path, since) {
    const q: Record<string, unknown> = { from: [{ collectionId: 'x' }], orderBy: [{ field: { fieldPath: 's' } }] };
    if (since) q.where = { fieldFilter: { field: { fieldPath: 's' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: since } } };
    const res = await req<Array<{ document?: FsDoc }>>('POST', `${base()}/trips/${path}:runQuery`, { structuredQuery: q });
    return (res ?? []).flatMap((x) => (x.document ? [toRemote(x.document)] : [])).filter((d): d is RemoteDoc => !!d);
  },

  async commit(path, writes) {
    const all = writes.map((w) => ({
      update: {
        name: docName(w.id === META ? `trips/${path}` : `trips/${path}/x/${w.id}`),
        fields: { c: { stringValue: w.c }, u: { integerValue: String(w.u) } },
      },
      updateTransforms: [{ fieldPath: 's', setToServerValue: 'REQUEST_TIME' }],
    }));
    for (let i = 0; i < all.length; i += 400) await req('POST', `${base()}:commit`, { writes: all.slice(i, i + 400) });
  },
};

/** The doc id of the trip's meta document (name, dates, stops). */
export const META = 'meta';

/** "…:05.12Z" and "…:05.123456Z" must compare correctly as text. */
export const normTs = (v: string) =>
  v.replace(/(\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/, (_m, hms: string, f?: string) => `${hms}.${(f ?? '').padEnd(9, '0')}Z`);
