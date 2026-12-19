import { Buffer, mainnetClient, roundAt, timelockDecrypt, timelockEncrypt } from 'tlock-js';
import { concat, fromUtf8, utf8 } from './bytes.js';
import { compact, expand } from './envelope.js';
import { encodePayoutAddress, payoutReceiver, writeCompactSize, type Network } from './unified.js';

const RECEIVER_LEN = 43;
const BANNER_MAX = 14;

export interface SecretMove {
  tile: number;
  banner: string;
  payoutAddress: string;
}

export interface OpenedMove extends SecretMove {
  drandRound: number;
}

let client: ReturnType<typeof mainnetClient> | undefined;
const drand = () => (client ??= mainnetClient());

export async function drandRoundAt(timeMs: number): Promise<number> {
  return roundAt(timeMs, await drand().chain().info());
}

export function cleanBanner(raw: string): string {
  const cleaned = raw.replace(/[^\p{L}\p{N} _.-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...cleaned].slice(0, BANNER_MAX).join('').trim() || 'Rider';
}

export function packMove(m: SecretMove, network: Network = 'test'): Uint8Array {
  if (!Number.isInteger(m.tile) || m.tile < 0 || m.tile > 255) throw new Error('tile out of range');
  const r = payoutReceiver(m.payoutAddress, network);
  return concat(new Uint8Array([m.tile]), writeCompactSize(r.typecode), r.data, utf8(cleanBanner(m.banner)));
}

export function unpackMove(plain: Uint8Array, network: Network = 'test'): SecretMove {
  const tile = plain[0];
  const typecode = plain[1];
  if (tile === undefined || typecode === undefined || typecode >= 0xfd || plain.length < 2 + RECEIVER_LEN) throw new Error('sealed move is malformed');
  const data = plain.slice(2, 2 + RECEIVER_LEN);
  return { tile, banner: cleanBanner(fromUtf8(plain.slice(2 + RECEIVER_LEN))), payoutAddress: encodePayoutAddress({ typecode, data }, network) };
}

/** Time-locks a move to a drand round: nobody, the referee included, can open it before that round is published. */
export async function sealMove(m: SecretMove, drandRound: number, network: Network = 'test'): Promise<Uint8Array> {
  return compact(await timelockEncrypt(drandRound, Buffer.from(packMove(m, network)), drand()));
}

export async function unsealMove(packed: Uint8Array, network: Network = 'test'): Promise<OpenedMove> {
  const { round, armored } = expand(packed);
  const plain = new Uint8Array(await timelockDecrypt(armored, drand()));
  return { ...unpackMove(plain, network), drandRound: round };
}
