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
  theme: string;
  muted: boolean;
  seenHowTo: boolean;
  moves: MyMove[];
}

const defaults: Local = { banner: '', address: '', theme: 'felt', muted: false, seenHowTo: false, moves: [] };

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

export const addMove = (m: MyMove): Local => saveLocal({ moves: [...current.moves.filter((x) => x.tag !== m.tag), m].slice(-200) });
