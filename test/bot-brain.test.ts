import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chooseBid, chooseTile } from '../src/referee/bot-brain.js';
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
