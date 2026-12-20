import { replay, type Incoming, type Replay } from '../../src/core/game.js';
import { encodeMove, newTag, parseMove, type GameConfig } from '../../src/core/memo.js';
import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { packMove, unpackMove, type OpenedMove, type SecretMove } from '../../src/core/seal.js';
import { encodeUnified } from '../../src/core/unified.js';
import { planBid, type Level } from '../../src/referee/bot-brain.js';
import { toPublic } from '../../src/referee/public-state.js';

const RIDERS = ['Kulan', 'Burkit', 'Saiga', 'Tulpar', 'Arlan', 'Bars', 'Sunkar', 'Kambar'];
export const PRACTICE_DEFAULTS = { bots: 4, level: 'normal' as Level, bell: 40 };
export const MAX_BOTS = RIDERS.length;
const BUDGET_COINS = 20;
const MIN_BID = 100_000;
const TURNS = 6;
const START_DELAY = 4;
const REVEAL_DELAY = 3;
const BOT_CHANCE = 0.85;
const BOT_SPREAD = 18;
const ALL_IN_PAUSE_MS = 2000;
const PRACTICE_SEAL = 0x50;
const DONE = -1;

export const randomAddress = (): string => encodeUnified('utest', [{ typecode: 3, data: crypto.getRandomValues(new Uint8Array(43)) }]);

/** Practice moves skip the drand time-lock so the bell can ring as soon as everyone has moved; nothing is secret from bots. */
export function practiceSeal(m: SecretMove, round: number): Uint8Array {
  const packed = packMove(m);
  const out = new Uint8Array(5 + packed.length);
  out[0] = PRACTICE_SEAL;
  new DataView(out.buffer).setUint32(1, round);
  out.set(packed, 5);
  return out;
}

export function practiceOpen(sealed: Uint8Array): OpenedMove | null {
  if (sealed.length < 6 || sealed[0] !== PRACTICE_SEAL) return null;
  try {
    const round = new DataView(sealed.buffer, sealed.byteOffset, sealed.byteLength).getUint32(1);
    return { ...unpackMove(sealed.slice(5)), drandRound: round };
  } catch {
    return null;
  }
}

export interface PracticeOptions {
  turnSeconds?: number;
  bots?: number;
  level?: Level;
  nowMs?: () => number;
  random?: () => number;
}

export interface Practice {
  tick: () => Promise<PublicState>;
  pay: (memo: string, zats: number) => void;
  seal: (m: SecretMove, round: number) => Uint8Array;
  allIn: () => boolean;
  purse: () => number;
  begin: () => void;
  budget: number;
}

interface Rider {
  banner: string;
  address: string;
  plan: Map<number, number>;
  spent: number;
}

/** A whole game inside the browser: same rules and replay as the referee, bots instead of people and no coins. */
export function createPractice(opts: PracticeOptions = {}): Practice {
  const turnSeconds = opts.turnSeconds ?? PRACTICE_DEFAULTS.bell;
  const level = opts.level ?? PRACTICE_DEFAULTS.level;
  const budget = BUDGET_COINS * MIN_BID;
  const nowMs = opts.nowMs ?? Date.now;
  const random = opts.random ?? Math.random;
  let skewSec = 0;
  const now = (): number => Math.floor(nowMs() / 1000) + skewSec;
  const lastCall = Math.min(8, Math.floor(turnSeconds / 4));
  const createdSec = now();
  let begun = false;
  const game: GameConfig = { id: 'practice', startAtSec: createdSec + START_DELAY, turnSeconds, turns: TURNS, minBidZats: MIN_BID };
  const bots = Math.max(1, Math.min(MAX_BOTS, opts.bots ?? PRACTICE_DEFAULTS.bots));
  const riders: Rider[] = RIDERS.slice(0, bots).map((name) => ({ banner: `Bot ${name}`, address: randomAddress(), plan: new Map(), spent: 0 }));
  let yourSpent = 0;
  const yourTurns = new Set<number>();
  const opened = new Map<string, OpenedMove | null>();
  let incoming: Incoming[] = [];
  let count = 0;
  let allInSinceMs: number | null = null;

  const add = (memo: string, zats: number): void => {
    count += 1;
    incoming = [...incoming, { txid: `practice-${count}`, timeSec: now(), confirmed: true, valueZats: zats, memo }];
  };

  const pay = (memo: string, zats: number): void => {
    const move = parseMove(memo);
    add(memo, zats);
    yourSpent += zats;
    if (!move) return;
    yourTurns.add(move.turn);
    for (const r of riders) {
      const at = r.plan.get(move.turn);
      if (at !== undefined && at > now() + 1) r.plan.set(move.turn, now() + 1);
    }
  };

  function planFor(turn: number): number {
    if (random() >= BOT_CHANCE) return DONE;
    const latest = bellAt(game, turn) - lastCall - 1;
    const wanted = yourTurns.has(turn) ? now() + 1 : now() + 2 + Math.floor(random() * BOT_SPREAD);
    return Math.max(now(), Math.min(wanted, latest));
  }

  function botsMove(s: PublicState): void {
    const seal = s.seal;
    if (!seal) return;
    for (const r of riders) {
      if (!r.plan.has(seal.turn)) r.plan.set(seal.turn, planFor(seal.turn));
      const at = r.plan.get(seal.turn) ?? DONE;
      if (at === DONE || now() < at) continue;
      r.plan.set(seal.turn, DONE);
      const plan = planBid(s, r.banner, budget - r.spent, TURNS - seal.turn + 1, level, random);
      if (!plan) continue;
      r.spent += plan.zats;
      const sealed = practiceSeal({ tile: plan.tile, banner: r.banner, payoutAddress: r.address }, seal.round);
      add(encodeMove({ turn: seal.turn, tag: newTag(), sealed }), plan.zats);
    }
  }

  function run(): Replay {
    const input = () => ({ game, announcedAtSec: game.startAtSec - 60, incoming, opened, nowSec: now(), revealDelaySec: REVEAL_DELAY, feeZats: 0 });
    let r = replay(input());
    while (r.needOpen.length > 0) {
      for (const need of r.needOpen) opened.set(need.txid, practiceOpen(need.sealed));
      r = replay(input());
    }
    return r;
  }

  function everyoneIn(s: PublicState): boolean {
    const turn = s.seal?.turn;
    if (s.phase !== 'open' || turn === undefined || turn !== s.turn || s.turnsResolved < turn - 1) return false;
    return yourTurns.has(turn) && riders.every((r) => r.plan.get(turn) === DONE);
  }

  function ringEarly(s: PublicState): void {
    if (!everyoneIn(s)) {
      allInSinceMs = null;
      return;
    }
    allInSinceMs ??= nowMs();
    if (nowMs() - allInSinceMs < ALL_IN_PAUSE_MS || !s.seal) return;
    skewSec += Math.max(0, s.seal.bellAtSec - now());
    allInSinceMs = null;
  }

  async function tick(): Promise<PublicState> {
    const s = toPublic({ network: 'test', vaultAddress: 'practice', nowSec: now(), lastCallSec: lastCall, faucet: false, simulated: true, game, announcedAtSec: game.startAtSec - 60, replay: run(), payout: null, viewingKey: null });
    botsMove(s);
    ringEarly(s);
    return s;
  }

  const begin = (): void => {
    if (begun) return;
    begun = true;
    skewSec -= Math.max(0, now() - createdSec);
  };

  return { tick, pay, seal: practiceSeal, allIn: () => allInSinceMs !== null, purse: () => budget - yourSpent, begin, budget };
}
