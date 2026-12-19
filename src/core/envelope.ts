import { concat, fromBase64, fromLatin1, latin1, toBase64, toBase64NoPad } from './bytes.js';

// drand quicknet (League of Entropy); tlock-js mainnetClient() targets this chain.
export const QUICKNET_CHAIN_HASH = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const VERSION = 1;
const AGE_INTRO = 'age-encryption.org/v1\n';
const ARMOR_BEGIN = '-----BEGIN AGE ENCRYPTED FILE-----';
const ARMOR_END = '-----END AGE ENCRYPTED FILE-----';
const MAC_LEN = 32;

export interface ParsedAge {
  round: number;
  chainHash: string;
  body: Uint8Array;
  mac: Uint8Array;
  payload: Uint8Array;
}

export function dearmor(armored: string): Uint8Array {
  const lines = armored.trim().split(/\r?\n/);
  if (lines[0] !== ARMOR_BEGIN || lines.at(-1) !== ARMOR_END) throw new Error('not an armored age file');
  return fromBase64(lines.slice(1, -1).join(''));
}

export function armor(binary: Uint8Array): string {
  const b64 = toBase64(binary).match(/.{1,64}/g) ?? [];
  return [ARMOR_BEGIN, ...b64, ARMOR_END, ''].join('\n');
}

export function parseAge(binary: Uint8Array): ParsedAge {
  const text = latin1(binary);
  const macAt = text.indexOf('\n--- ');
  if (!text.startsWith(AGE_INTRO) || macAt < 0) throw new Error('unexpected age header');
  const macLineEnd = text.indexOf('\n', macAt + 5);
  if (macLineEnd < 0) throw new Error('age header has no MAC line end');
  const headerLines = text.slice(AGE_INTRO.length, macAt).split('\n');
  const stanza: string[] = headerLines[0]?.split(' ') ?? [];
  if (stanza.length !== 4 || stanza[0] !== '->' || stanza[1] !== 'tlock') throw new Error('not a tlock stanza');
  const round = Number(stanza[2]);
  if (!Number.isSafeInteger(round) || round <= 0 || round > 0xffffffff) throw new Error('bad tlock round');
  const body = fromBase64(headerLines.slice(1).join(''));
  const mac = fromBase64(text.slice(macAt + 5, macLineEnd));
  if (mac.length !== MAC_LEN) throw new Error('bad age MAC length');
  return { round, chainHash: stanza[3] ?? '', body, mac, payload: binary.slice(macLineEnd + 1) };
}

export function buildAge(p: ParsedAge): Uint8Array {
  const bodyB64 = toBase64NoPad(p.body);
  const wrapped: string[] = bodyB64.match(/.{1,64}/g) ?? [];
  // age requires the last body line to be shorter than 64 columns, so a full last line gets an empty one after it.
  const bodyLines = bodyB64.length % 64 === 0 ? [...wrapped, ''] : wrapped;
  const header =
    AGE_INTRO +
    `-> tlock ${p.round} ${p.chainHash}\n` +
    bodyLines.join('\n') +
    `\n--- ${toBase64NoPad(p.mac)}\n`;
  return concat(fromLatin1(header), p.payload);
}

/** Packs a tlock age file into the bytes that vary; everything constant is rebuilt by expand(). */
export function compact(armored: string): Uint8Array {
  const p = parseAge(dearmor(armored));
  if (p.chainHash !== QUICKNET_CHAIN_HASH) throw new Error('sealed for an unexpected drand chain');
  if (p.body.length > 255) throw new Error('tlock body too long');
  const head = new Uint8Array(6);
  head[0] = VERSION;
  new DataView(head.buffer).setUint32(1, p.round);
  head[5] = p.body.length;
  return concat(head, p.body, p.mac, p.payload);
}

export function expand(packed: Uint8Array): { round: number; armored: string } {
  if (packed.length < 6 || packed[0] !== VERSION) throw new Error('unknown envelope version');
  const view = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
  const round = view.getUint32(1);
  const bodyLen = packed[5] ?? 0;
  const macStart = 6 + bodyLen;
  if (packed.length < macStart + MAC_LEN + 1) throw new Error('envelope truncated');
  const age = buildAge({
    round,
    chainHash: QUICKNET_CHAIN_HASH,
    body: packed.slice(6, macStart),
    mac: packed.slice(macStart, macStart + MAC_LEN),
    payload: packed.slice(macStart + MAC_LEN),
  });
  return { round, armored: armor(age) };
}
