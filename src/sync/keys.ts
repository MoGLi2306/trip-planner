/**
 * Keys and links for a shared trip.
 *
 *   dataKey  random 128-bit secret, in every link. It yields:
 *              path = SHA-256("tp-path:"+dataKey)  → where the trip lives in Firestore
 *              ck   = SHA-256("tp-enc:"+dataKey)   → AES-256-GCM key; the server sees only ciphertext
 *   signing  an ECDSA P-256 key pair. Every document is signed with the private key.
 *              view link  = dataKey + public key  → can read and verify, cannot sign
 *              edit link  = dataKey + private key → can read and write
 *
 * Firestore rules cannot check signatures, so someone with a view link could
 * still write garbage to the server; every app ignores it (bad signature), and
 * editors' apps write the good version back (see engine.ts).
 *
 * Links never go to any server: the secrets are in the #fragment.
 */
import { fromB64u, toB64u } from '../lib/base64url';

export type Role = 'owner' | 'edit' | 'view';

export interface ShareKeys {
  dataKey: string;
  /** public key, JWK x / y (base64url) */
  x: string;
  y: string;
  /** private key, JWK d (base64url). Only owners and editors have it. */
  d?: string;
}

export interface TripCrypto {
  path: string;
  ck: CryptoKey;
  verifyKey: CryptoKey;
  signKey?: CryptoKey;
}

const TE = new TextEncoder();
const TD = new TextDecoder();
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;

const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', TE.encode(s)));

export async function newShareKeys(): Promise<ShareKeys> {
  const dataKey = toB64u(crypto.getRandomValues(new Uint8Array(16)));
  const pair = await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { dataKey, x: jwk.x!, y: jwk.y!, d: jwk.d! };
}

const cache = new Map<string, Promise<TripCrypto>>();

export function tripCrypto(k: ShareKeys): Promise<TripCrypto> {
  const id = `${k.dataKey}.${k.x}.${k.d ?? ''}`;
  if (!cache.has(id)) cache.set(id, build(k));
  return cache.get(id)!;
}

async function build(k: ShareKeys): Promise<TripCrypto> {
  const path = Array.from((await sha256('tp-path:' + k.dataKey)).slice(0, 16), (b) =>
    b.toString(16).padStart(2, '0')).join('');
  const ck = await crypto.subtle.importKey('raw', await sha256('tp-enc:' + k.dataKey), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const pub = { kty: 'EC', crv: 'P-256', x: k.x, y: k.y, ext: true };
  const verifyKey = await crypto.subtle.importKey('jwk', pub, ECDSA, false, ['verify']);
  const signKey = k.d ? await crypto.subtle.importKey('jwk', { ...pub, d: k.d }, ECDSA, false, ['sign']) : undefined;
  return { path, ck, verifyKey, signKey };
}

// ---- documents: sign, then encrypt --------------------------------------

interface Envelope { u: number; j: string; sig: string }

const signed = (docId: string, u: number, j: string) => TE.encode(`${docId}\n${u}\n${j}`);

/** Encrypts and signs one document body. docId and u are bound in, so a
 *  ciphertext cannot be moved to another document or replayed as newer. */
export async function sealDoc(tc: TripCrypto, docId: string, u: number, body: unknown): Promise<string> {
  if (!tc.signKey) throw new Error('view-only: cannot write');
  const j = JSON.stringify(body);
  const sig = toB64u(new Uint8Array(await crypto.subtle.sign(SIG, tc.signKey, signed(docId, u, j))));
  const env: Envelope = { u, j, sig };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: TE.encode(docId) }, tc.ck, TE.encode(JSON.stringify(env))));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv);
  all.set(ct, 12);
  return toB64u(all);
}

/** Returns the body, or null when the key is wrong, the data was tampered
 *  with, or the signature is not from an editor. */
export async function openDoc(tc: TripCrypto, docId: string, u: number, c: string): Promise<unknown | null> {
  try {
    const all = fromB64u(c);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: all.slice(0, 12), additionalData: TE.encode(docId) }, tc.ck, all.slice(12));
    const env = JSON.parse(TD.decode(plain)) as Envelope;
    if (env.u !== u) return null;
    const ok = await crypto.subtle.verify(SIG, tc.verifyKey, fromB64u(env.sig), signed(docId, u, env.j));
    return ok ? JSON.parse(env.j) : null;
  } catch {
    return null;
  }
}

// ---- links ---------------------------------------------------------------

/** "v.<dataKey>.<x>.<y>" or "e.<dataKey>.<x>.<y>.<d>" */
export function encodeInvite(k: ShareKeys, role: 'view' | 'edit'): string {
  if (role === 'edit') {
    if (!k.d) throw new Error('no edit rights to share');
    return ['e', k.dataKey, k.x, k.y, k.d].join('.');
  }
  return ['v', k.dataKey, k.x, k.y].join('.');
}

export function decodeInvite(code: string): { keys: ShareKeys; role: 'view' | 'edit' } | null {
  const [r, dataKey, x, y, d] = code.split('.');
  if (!dataKey || !x || !y) return null;
  if (r === 'v') return { keys: { dataKey, x, y }, role: 'view' };
  if (r === 'e' && d) return { keys: { dataKey, x, y, d }, role: 'edit' };
  return null;
}

/**
 * "My devices" link: the full key set (with d) of the user's own library,
 * the encrypted list of their trips. Only for the user's own devices.
 *   "l.<dataKey>.<x>.<y>.<d>"
 */
export function encodeDeviceLink(k: ShareKeys): string {
  if (!k.d) throw new Error('no library key');
  return ['l', k.dataKey, k.x, k.y, k.d].join('.');
}

export function decodeDeviceLink(code: string): ShareKeys | null {
  const [r, dataKey, x, y, d] = code.split('.');
  return r === 'l' && dataKey && x && y && d ? { dataKey, x, y, d } : null;
}
