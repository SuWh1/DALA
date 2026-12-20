import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chooseBid, chooseTile, planBid, type Level } from '../src/referee/bot-brain.js';
import { BOARD } from '../src/core/board.js';
import type { PublicState } from '../src/core/public.js';

const MIN = 100_000;

function stateWith(tiles: Record<number, { owner: string | null; strength: number }>): PublicState {
  return {
    network: 'test', vaultAddress: '', nowSec: 0,
    game: { id: 't', startAtSec: 0, turnSeconds: 60, turns: 4, minBidZats: MIN },
    announcedAtSec: 0, phase: 'open', turn: 1, bellAtSec: 60, seal: null, sealed: {}, turnsResolved: 0,
    board: BOARD.map((t) => tiles[t.index] ?? { owner: null, strength: 0 }),
    players: [{ id: 'p0', banner: 'Bot A', color: 0, points: 0, tiles: 0 }, { id: 'p1', banner: 'Bot B', color: 1, points: 0, tiles: 0 }],
    potZats: 0, prizes: [], history: [], payout: null, viewingKey: null, faucet: false, simulated: true,
  };
}

describe('bot brain', () => {
  it('should never bid more than five minimum bids', () => {
    const s = stateWith({ 0: { owner: 'p1', strength: MIN * 40 } });
    for (let i = 0; i < 200; i++) assert.ok(chooseBid(s, 0, MIN) <= MIN * 5);
  });

  it('should bid one or two minimum bids on open land', () => {
    const s = stateWith({});
    for (let i = 0; i < 200; i++) assert.ok([MIN, MIN * 2].includes(chooseBid(s, 3, MIN)));
  });

  it('should not chase a tile held stronger than it can ever beat', () => {
    const fortress = Object.fromEntries(BOARD.map((t) => [t.index, { owner: 'p1', strength: MIN * 40 }]));
    const s = stateWith({ ...fortress, 5: { owner: null, strength: 0 } });
    for (let i = 0; i < 200; i++) assert.equal(chooseTile(s, 'Bot A'), 5);
  });
});

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS: Level[] = ['easy', 'normal', 'hard'];
const PEAK = BOARD.find((t) => t.points === 3)?.index ?? 0;

describe('smart bot plans', () => {
  it('should never bid more than its purse', () => {
    const s = stateWith({ [PEAK]: { owner: 'p1', strength: MIN * 3 } });
    for (const level of LEVELS) {
      const rnd = seeded(7);
      for (let i = 0; i < 200; i++) {
        const plan = planBid(s, 'Bot A', MIN * 3, 2, level, rnd);
        if (plan) assert.ok(plan.zats <= MIN * 3, `${level} bid ${plan.zats}`);
      }
    }
  });

  it('should keep coins for the bells still to come', () => {
    const s = stateWith({});
    const rnd = seeded(11);
    for (let i = 0; i < 200; i++) {
      const plan = planBid(s, 'Bot A', MIN * 20, 6, 'normal', rnd);
      assert.ok(plan && plan.zats <= (MIN * 20 * 2) / 6, `spent ${plan?.zats} of 20 coins with 6 bells left`);
    }
  });

  it('should bid more than the strength of a region it attacks', () => {
    const held = Object.fromEntries(BOARD.map((t) => [t.index, { owner: 'p1', strength: MIN * 2 }]));
    const rnd = seeded(3);
    for (let i = 0; i < 100; i++) {
      const plan = planBid(stateWith(held), 'Bot A', MIN * 20, 3, 'hard', rnd);
      assert.ok(plan && plan.zats > MIN * 2, `bid ${plan?.zats} cannot take a region of strength ${MIN * 2}`);
    }
  });

  it('should skip the bell when it cannot afford the smallest bid', () => {
    assert.equal(planBid(stateWith({}), 'Bot A', MIN - 1, 3, 'normal', seeded(1)), null);
  });

  it('should go after the leader more often on hard than on normal', () => {
    const leaderLand = BOARD.filter((t) => t.points > 1).map((t) => t.index);
    const s = { ...stateWith(Object.fromEntries(leaderLand.map((i) => [i, { owner: 'p1', strength: MIN }]))), players: [{ id: 'p1', banner: 'You', color: 1, points: 15, tiles: 7 }, { id: 'p0', banner: 'Bot A', color: 0, points: 0, tiles: 0 }] };
    const hits = (level: Level): number => {
      const rnd = seeded(5);
      let n = 0;
      for (let i = 0; i < 400; i++) if (leaderLand.includes(planBid(s, 'Bot A', MIN * 20, 4, level, rnd)?.tile ?? -1)) n += 1;
      return n;
    };
    assert.ok(hits('hard') > hits('normal') * 1.3, `hard ${hits('hard')} vs normal ${hits('normal')}`);
  });
});
