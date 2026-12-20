import type { PublicState } from '../../src/core/public.js';
import { myPlayerIds } from './format.js';

const KEY = 'dala.v1';

export interface MyMove {
  gameKey: string;
  turn: number;
  tile: number;
  zats: number;
  tag: string;
  atSec: number;
}

export interface Local {
  banner: string;
  address: string;
  muted: boolean;
  seenHowTo: boolean;
  moves: MyMove[];
}

const defaults: Local = { banner: '', address: '', muted: false, seenHowTo: false, moves: [] };

function read(): Local {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...defaults, ...(JSON.parse(raw) as Partial<Local>) } : defaults;
  } catch {
    return defaults;
  }
}

let current = read();

export const local = (): Local => current;

export function saveLocal(patch: Partial<Local>): Local {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // private mode: keep it for this visit only
  }
  return current;
}

export function myTags(s: PublicState): Set<string> {
  if (!s.game) return new Set();
  const key = `${s.game.id}:${s.game.startAtSec}`;
  return new Set(current.moves.filter((m) => m.gameKey === key).map((m) => m.tag));
}

export const me = (s: PublicState): Set<string> => myPlayerIds(s, myTags(s));

export function bidThisBell(s: PublicState): boolean {
  const mine = myTags(s);
  return !!s.seal && (s.sealed[s.seal.turn] ?? []).some((t) => mine.has(t));
}

export const addMove = (m: MyMove): Local => saveLocal({ moves: [...current.moves.filter((x) => x.tag !== m.tag), m].slice(-200) });
