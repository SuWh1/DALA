import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { myPlayerIds, niceUp } from '../web/src/format.js';
import type { PublicState } from '../src/core/public.js';
import { addMove, me, myTags } from '../web/src/local.js';

describe('niceUp', () => {
  it('should round a bid up to the next 1, 2 or 5 step', () => {
    assert.equal(niceUp(100_000), 100_000);
    assert.equal(niceUp(100_001), 200_000);
    assert.equal(niceUp(410_000), 500_000);
    assert.equal(niceUp(600_000), 1_000_000);
  });

  it('should fall back to the smallest step for nonsense input', () => {
    assert.equal(niceUp(Number.NaN), 10_000);
    assert.equal(niceUp(-5), 10_000);
  });
});

describe('myPlayerIds', () => {
  it('should find every player that one of my moves became', () => {
    const s = { history: [{ turn: 1, fights: [], moves: [
      { tag: 'AAAA', bidZats: 1, tile: 1, player: 'p0', counted: true },
      { tag: 'BBBB', bidZats: 1, tile: 2, player: 'p1', counted: true },
    ] }] } as unknown as PublicState;
    assert.deepEqual([...myPlayerIds(s, new Set(['BBBB']))], ['p1']);
  });
});

describe('my moves', () => {
  it('should only count moves saved for the game on screen', () => {
    const game = { id: 'g', startAtSec: 100, turnSeconds: 60, turns: 3, minBidZats: 1 };
    addMove({ gameKey: 'g:100', turn: 1, tile: 1, zats: 1, tag: 'MMMM', atSec: 1 });
    addMove({ gameKey: 'old:1', turn: 1, tile: 2, zats: 1, tag: 'NNNN', atSec: 1 });
    const s = { game, history: [{ turn: 1, fights: [], moves: [
      { tag: 'MMMM', bidZats: 1, tile: 1, player: 'p0', counted: true },
      { tag: 'NNNN', bidZats: 1, tile: 2, player: 'p1', counted: true },
    ] }] } as unknown as PublicState;
    assert.deepEqual([...myTags(s)], ['MMMM']);
    assert.deepEqual([...me(s)], ['p0']);
  });
});
