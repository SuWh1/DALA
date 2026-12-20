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

export function chooseBid(s: PublicState, tile: number, minBid: number): number {
  const t = s.board[tile];
  const holder = s.players.find((p) => p.id === t?.owner);
  const base = holder ? Math.max(minBid, (t?.strength ?? 0) + minBid) : minBid;
  return Math.min(base * (1 + Math.floor(Math.random() * 2)), minBid * MAX_BID_STEPS);
}
