import { BOARD, neighbors } from '../core/board.js';
import type { PublicState } from '../core/public.js';

const MAX_BID_STEPS = 5;
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T;

/** A simple rider: mostly pushes out from land it holds, sometimes jumps at a valuable tile, never chases a tile it cannot afford. */
export function chooseTile(s: PublicState, banner: string): number {
  const minBid = s.game?.minBidZats ?? 100_000;
  const me = s.players.find((p) => p.banner === banner)?.id;
  const affordable = (i: number): boolean => (s.board[i]?.owner === me ? true : (s.board[i]?.strength ?? 0) + minBid <= minBid * MAX_BID_STEPS);
  const mine = s.board.flatMap((t, i) => (me && t.owner === me ? [i] : []));
  const frontier = [...new Set(mine.flatMap((i) => neighbors(i)))].filter((i) => !mine.includes(i) && affordable(i));
  if (frontier.length > 0 && Math.random() < 0.7) return pick(frontier);
  const valuable = BOARD.filter((t) => t.points > 1 && s.board[t.index]?.owner !== me && affordable(t.index)).map((t) => t.index);
  if (valuable.length > 0 && Math.random() < 0.5) return pick(valuable);
  const open = BOARD.filter((t) => affordable(t.index)).map((t) => t.index);
  return open.length > 0 ? pick(open) : pick(BOARD).index;
}

export type Level = 'easy' | 'normal' | 'hard';
export const LEVELS: readonly Level[] = ['easy', 'normal', 'hard'];

export interface BotPlan {
  tile: number;
  zats: number;
}

const PACE = { normal: 1.2, hard: 1.6 } as const;
const EXTRA_COINS = { normal: 2, hard: 4 } as const;

/** Hidden simultaneous bids punish predictable play, so the smart rider picks by weighted chance and adds a random margin. */
export function planBid(s: PublicState, banner: string, purse: number, bellsLeft: number, level: Level, random: () => number = Math.random): BotPlan | null {
  const min = s.game?.minBidZats ?? 100_000;
  if (purse < min) return null;
  if (level === 'easy') {
    const tile = chooseTile(s, banner);
    return { tile, zats: Math.min(chooseBid(s, tile, min), purse) };
  }
  const me = s.players.find((p) => p.banner === banner)?.id;
  const leader = s.players.find((p) => p.id !== me && p.points > 0)?.id;
  const allowance = Math.min(purse, Math.max(min, Math.floor(((purse / Math.max(1, bellsLeft)) * PACE[level]) / min) * min));
  const options = BOARD.flatMap((t) => {
    const here = s.board[t.index];
    const mine = me !== undefined && here?.owner === me;
    const cost = here?.owner && !mine ? here.strength + min : min;
    if (cost > allowance) return [];
    let value = mine ? (level === 'hard' && t.points > 1 ? t.points / 2 : 0) : t.points;
    if (!mine && leader !== undefined && here?.owner === leader && level === 'hard') value *= 2;
    if (!mine && me !== undefined && neighbors(t.index).some((n) => s.board[n]?.owner === me)) value *= 1.25;
    return value > 0 ? [{ tile: t.index, cost, weight: (value / (cost / min)) ** (level === 'hard' ? 2 : 1) }] : [];
  });
  const last = options[options.length - 1];
  if (!last) return null;
  let roll = random() * options.reduce((n, o) => n + o.weight, 0);
  const pick = options.find((o) => (roll -= o.weight) < 0) ?? last;
  return { tile: pick.tile, zats: Math.min(allowance, pick.cost + Math.floor(random() * EXTRA_COINS[level]) * min) };
}

export function chooseBid(s: PublicState, tile: number, minBid: number): number {
  const t = s.board[tile];
  const holder = s.players.find((p) => p.id === t?.owner);
  const base = holder ? Math.max(minBid, (t?.strength ?? 0) + minBid) : minBid;
  return Math.min(base * (1 + Math.floor(Math.random() * 2)), minBid * MAX_BID_STEPS);
}
