import { BOARD, neighbors } from '../core/board.js';
import type { PublicState } from '../core/public.js';

const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T;

/** A simple rider: mostly pushes out from land it holds, sometimes jumps at a valuable tile. */
export function chooseTile(s: PublicState, banner: string): number {
  const me = s.players.find((p) => p.banner === banner)?.id;
  const mine = s.board.flatMap((t, i) => (me && t.owner === me ? [i] : []));
  const frontier = [...new Set(mine.flatMap((i) => neighbors(i)))].filter((i) => !mine.includes(i));
  if (frontier.length > 0 && Math.random() < 0.7) return pick(frontier);
  const valuable = BOARD.filter((t) => t.points > 1 && s.board[t.index]?.owner !== me).map((t) => t.index);
  return valuable.length > 0 && Math.random() < 0.5 ? pick(valuable) : pick(BOARD).index;
}

export function chooseBid(s: PublicState, tile: number, minBid: number): number {
  const strength = s.board[tile]?.strength ?? 0;
  const base = Math.max(minBid, strength + minBid);
  return base * (1 + Math.floor(Math.random() * 2));
}
