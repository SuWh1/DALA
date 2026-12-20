import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Replay } from '../src/core/game.js';
import { toPublic, type PublicInput } from '../src/referee/public-state.js';

function input(replay: unknown): PublicInput {
  return { network: 'test', vaultAddress: 'v', nowSec: 0, lastCallSec: 0, faucet: false, simulated: false, game: null, announcedAtSec: null, replay: replay as Replay, payout: null, viewingKey: null };
}

const base = {
  board: [], history: [], sealedByTurn: {}, turnsResolved: 1, potZats: 1000, over: false,
  players: { addrA: { banner: 'Zed', color: 0 }, addrB: { banner: 'Ann', color: 1 }, addrC: { banner: 'Max', color: 2 }, addrD: { banner: 'Bo', color: 3 } },
  standings: [
    { player: 'addrC', banner: 'Max', points: 3, tiles: 2 },
    { player: 'addrB', banner: 'Ann', points: 2, tiles: 1 },
    { player: 'addrA', banner: 'Zed', points: 2, tiles: 1 },
  ],
  prizes: [{ player: 'addrC', zats: 600 }, { player: 'addrB', zats: 300 }, { player: 'addrA', zats: 100 }],
};

describe('toPublic players', () => {
  it('should list tied players in the same order the prizes are paid', () => {
    const s = toPublic(input(base));
    assert.deepEqual(s.players.slice(0, 3).map((p) => p.id), s.prizes.map((z) => z.player));
  });

  it('should list players without land after everyone who holds land', () => {
    const s = toPublic(input(base));
    assert.equal(s.players.at(-1)?.banner, 'Bo');
  });
});
