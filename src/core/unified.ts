import { blake2b } from '@noble/hashes/blake2b';
import { bech32, bech32m } from 'bech32';
import { concat, utf8 } from './bytes.js';

// ZIP-316 Unified Addresses: F4Jumble + TLV receivers + 16-byte HRP padding, bech32m-encoded.
const LIMIT = 1023;
const PAD_LEN = 16;
const H_PERSONAL = 'UA_F4Jumble_H';
const G_PERSONAL = 'UA_F4Jumble_G';
export const SAPLING = 2;
const SHIELDED_RECEIVER_LEN = 43;

export interface Receiver {
  typecode: number;
  data: Uint8Array;
}

const xor = (a: Uint8Array, b: Uint8Array): Uint8Array => a.map((v, i) => v ^ (b[i] ?? 0));

function personal(tag: string, i: number, j: number): Uint8Array {
  return concat(utf8(tag), new Uint8Array([i, j & 0xff, j >> 8]));
}

const hashH = (i: number, u: Uint8Array, outLen: number): Uint8Array =>
  blake2b(u, { dkLen: outLen, personalization: personal(H_PERSONAL, i, 0) });

function hashG(i: number, u: Uint8Array, outLen: number): Uint8Array {
  const blocks = Array.from({ length: Math.ceil(outLen / 64) }, (_, j) =>
    blake2b(u, { dkLen: 64, personalization: personal(G_PERSONAL, i, j) }),
  );
  return concat(...blocks).slice(0, outLen);
}

const splitLen = (m: Uint8Array): number => Math.min(64, Math.floor(m.length / 2));

export function f4jumble(m: Uint8Array): Uint8Array {
  const l = splitLen(m);
  const a = m.slice(0, l);
  const b = m.slice(l);
  const x = xor(b, hashG(0, a, b.length));
  const y = xor(a, hashH(0, x, l));
  const d = xor(x, hashG(1, y, x.length));
  const c = xor(y, hashH(1, d, l));
  return concat(c, d);
}

export function f4jumbleInv(m: Uint8Array): Uint8Array {
  const l = splitLen(m);
  const c = m.slice(0, l);
  const d = m.slice(l);
  const y = xor(c, hashH(1, d, l));
  const x = xor(d, hashG(1, y, d.length));
  const a = xor(y, hashH(0, x, l));
  const b = xor(x, hashG(0, a, x.length));
  return concat(a, b);
}

function readCompactSize(bytes: Uint8Array, at: number): [number, number] {
  const first = bytes[at];
  if (first === undefined) throw new Error('truncated receiver');
  if (first < 0xfd) return [first, at + 1];
  if (first === 0xfd) return [(bytes[at + 1] ?? 0) | ((bytes[at + 2] ?? 0) << 8), at + 3];
  throw new Error('receiver typecode too large');
}

export function writeCompactSize(n: number): Uint8Array {
  if (n < 0xfd) return new Uint8Array([n]);
  if (n <= 0xffff) return new Uint8Array([0xfd, n & 0xff, n >> 8]);
  throw new Error('value too large');
}

function padding(hrp: string): Uint8Array {
  const pad = new Uint8Array(PAD_LEN);
  pad.set(utf8(hrp));
  return pad;
}

export function decodeUnified(address: string): { hrp: string; receivers: Receiver[] } {
  const { prefix, words } = bech32m.decode(address.trim().toLowerCase(), LIMIT);
  const raw = f4jumbleInv(Uint8Array.from(bech32m.fromWords(words)));
  const pad = raw.slice(raw.length - PAD_LEN);
  if (!pad.every((v, i) => v === padding(prefix)[i])) throw new Error('unified address padding mismatch');
  const body = raw.slice(0, raw.length - PAD_LEN);
  const receivers: Receiver[] = [];
  let at = 0;
  while (at < body.length) {
    const [typecode, afterType] = readCompactSize(body, at);
    const [len, afterLen] = readCompactSize(body, afterType);
    if (afterLen + len > body.length) throw new Error('receiver overruns address');
    receivers.push({ typecode, data: body.slice(afterLen, afterLen + len) });
    at = afterLen + len;
  }
  return { hrp: prefix, receivers };
}

export function encodeUnified(hrp: string, receivers: Receiver[]): string {
  const tlv = receivers.map((r) => concat(writeCompactSize(r.typecode), writeCompactSize(r.data.length), r.data));
  const jumbled = f4jumble(concat(...tlv, padding(hrp)));
  return bech32m.encode(hrp, bech32m.toWords(jumbled), LIMIT);
}

export const HRP = {
  test: { unified: 'utest', sapling: 'ztestsapling' },
  main: { unified: 'u', sapling: 'zs' },
} as const;
export type Network = keyof typeof HRP;

/** Picks the newest shielded receiver (highest typecode) so a payout fits in a memo. */
export function payoutReceiver(address: string, network: Network = 'test'): Receiver {
  const hrp = HRP[network];
  const lower = address.trim().toLowerCase();
  if (lower.startsWith(hrp.sapling + '1')) {
    const { prefix, words } = bech32.decode(lower, LIMIT);
    const data = Uint8Array.from(bech32.fromWords(words));
    if (prefix !== hrp.sapling || data.length !== SHIELDED_RECEIVER_LEN) throw new Error('not a valid Sapling address');
    return { typecode: SAPLING, data };
  }
  if (!lower.startsWith(hrp.unified + '1')) throw new Error(`not a ${network}net shielded address`);
  const decoded = decodeUnified(lower);
  if (decoded.hrp !== hrp.unified) throw new Error('wrong network');
  const shielded = decoded.receivers
    .filter((r) => r.typecode >= SAPLING && r.data.length === SHIELDED_RECEIVER_LEN)
    .sort((a, b) => b.typecode - a.typecode);
  const best = shielded[0];
  if (!best) throw new Error('address has no shielded receiver');
  return best;
}

export function encodePayoutAddress(r: Receiver, network: Network = 'test'): string {
  const hrp = HRP[network];
  if (r.data.length !== SHIELDED_RECEIVER_LEN) throw new Error('bad receiver length');
  if (r.typecode === SAPLING) return bech32.encode(hrp.sapling, bech32.toWords(r.data), LIMIT);
  return encodeUnified(hrp.unified, [r]);
}
