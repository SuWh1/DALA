import type { GameConfig } from './memo.js';

export type Phase = 'waiting' | 'open' | 'last-call' | 'over';

export const bellAt = (g: GameConfig, turn: number): number => g.startAtSec + turn * g.turnSeconds;

export function turnAt(g: GameConfig, nowSec: number): number | null {
  if (nowSec < g.startAtSec) return null;
  const turn = Math.floor((nowSec - g.startAtSec) / g.turnSeconds) + 1;
  return turn > g.turns ? null : turn;
}

export function phaseAt(g: GameConfig, nowSec: number, lastCallSeconds: number): Phase {
  if (nowSec < g.startAtSec) return 'waiting';
  const turn = turnAt(g, nowSec);
  if (turn === null) return 'over';
  return bellAt(g, turn) - nowSec <= lastCallSeconds ? 'last-call' : 'open';
}
