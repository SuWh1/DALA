import { fromBase64Url, toBase64Url, utf8 } from './bytes.js';

export const MOVE_PREFIX = 'DALA1';
export const GAME_PREFIX = 'DALAG';
export const MAX_MEMO_BYTES = 512;
const TAG_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TAG_RE = /^[0-9A-HJKMNP-TV-Z]{4}$/;
const ID_RE = /^[a-z0-9-]{1,16}$/;

export interface MoveMemo {
  turn: number;
  tag: string;
  sealed: Uint8Array;
}

export interface GameConfig {
  id: string;
  startAtSec: number;
  turnSeconds: number;
  turns: number;
  minBidZats: number;
}

export const newTag = (): string => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => TAG_ALPHABET[b % 32]).join('');

const posInt = (s: string | undefined): number | null => (s && /^\d{1,12}$/.test(s) && Number(s) > 0 ? Number(s) : null);

function checkSize(memo: string): string {
  const size = utf8(memo).length;
  if (size > MAX_MEMO_BYTES) throw new Error(`memo is ${size} bytes, over the ${MAX_MEMO_BYTES}-byte limit`);
  return memo;
}

export function encodeMove(m: MoveMemo): string {
  if (!TAG_RE.test(m.tag)) throw new Error('bad tag');
  return checkSize([MOVE_PREFIX, m.turn, m.tag, toBase64Url(m.sealed)].join('|'));
}

export function parseMove(memo: string): MoveMemo | null {
  const parts = memo.trim().split('|');
  if (parts.length !== 4 || parts[0] !== MOVE_PREFIX) return null;
  const turn = posInt(parts[1]);
  const tag = parts[2] ?? '';
  if (turn === null || !TAG_RE.test(tag) || !parts[3]) return null;
  try {
    return { turn, tag, sealed: fromBase64Url(parts[3]) };
  } catch {
    return null;
  }
}

export function encodeGame(g: GameConfig): string {
  if (!ID_RE.test(g.id)) throw new Error('bad game id');
  return checkSize([GAME_PREFIX, g.id, g.startAtSec, g.turnSeconds, g.turns, g.minBidZats].join('|'));
}

export function parseGame(memo: string): GameConfig | null {
  const parts = memo.trim().split('|');
  if (parts.length !== 6 || parts[0] !== GAME_PREFIX || !ID_RE.test(parts[1] ?? '')) return null;
  const [startAtSec, turnSeconds, turns, minBidZats] = parts.slice(2).map(posInt);
  if (!startAtSec || !turnSeconds || !turns || !minBidZats || turnSeconds < 60 || turns > 96) return null;
  return { id: parts[1]!, startAtSec, turnSeconds, turns, minBidZats };
}
