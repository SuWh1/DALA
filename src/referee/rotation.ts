import { encodeGame, parseGame, type GameConfig } from '../core/memo.js';
import type { PublicState } from '../core/public.js';

export interface Rotation {
  bells: number;
  turnSeconds: number;
  minBidZats: number;
  breakSec: number;
  untilSec: number;
}

const LEAD_SEC = 300;

/** ROTATE="bells|minutes|minTaz|breakMinutes|untilISO" starts the next game after each one ends, until the last day. */
export function parseRotation(spec: string): Rotation | null {
  if (!spec) return null;
  const [bells, minutes, minTaz, breakMinutes, until] = spec.split('|');
  const rotation = {
    bells: Number(bells),
    turnSeconds: Math.round(Number(minutes) * 60),
    minBidZats: Math.round(Number(minTaz) * 1e8),
    breakSec: Math.round(Number(breakMinutes) * 60),
    untilSec: Math.floor(Date.parse(until ?? '') / 1000),
  };
  const sample = { id: 'd1', startAtSec: rotation.untilSec, turnSeconds: rotation.turnSeconds, turns: rotation.bells, minBidZats: rotation.minBidZats };
  const ok = rotation.breakSec >= 0 && Number.isFinite(rotation.untilSec) && /[+-]\d\d:\d\d$|Z$/.test(until ?? '') && parseGame(encodeGame(sample)) !== null;
  if (!ok) throw new Error('ROTATE must look like 16|30|0.001|30|2026-12-27T20:00:00+05:00');
  return rotation;
}

export const nextGameId = (id: string): string => {
  const m = /^(.*?)(\d+)$/.exec(id);
  return m ? `${m[1]}${Number(m[2]) + 1}` : `${id}2`;
};

export function nextGame(s: Pick<PublicState, 'phase' | 'game' | 'payout'>, nowSec: number, r: Rotation): GameConfig | null {
  if (!s.game || s.phase !== 'over' || s.payout === null) return null;
  const endSec = s.game.startAtSec + s.game.turns * s.game.turnSeconds;
  if (nowSec < endSec + r.breakSec) return null;
  const startAtSec = Math.ceil((nowSec + LEAD_SEC) / 300) * 300;
  if (startAtSec >= r.untilSec) return null;
  return { id: nextGameId(s.game.id), startAtSec, turnSeconds: r.turnSeconds, turns: r.bells, minBidZats: r.minBidZats };
}

export const shouldAnnounce = (planned: GameConfig, current: GameConfig | null): boolean => current === null || planned.startAtSec > current.startAtSec;
