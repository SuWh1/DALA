import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { barPlayers, duration, every, myPlayerIds, ordinal } from '../web/src/format.js';
import type { PublicState } from '../src/core/public.js';
import { addMove, me, myTags } from '../web/src/local.js';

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

describe('barPlayers', () => {
  const ranked = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }));

  it('should put my player first even when ranked last', () => {
    assert.deepEqual(barPlayers(ranked, new Set(['f']), 4).map((p) => p.id), ['f', 'a', 'b', 'c']);
  });

  it('should show the top of the ranking when I have not played', () => {
    assert.deepEqual(barPlayers(ranked, new Set(), 4).map((p) => p.id), ['a', 'b', 'c', 'd']);
  });

  it('should show everyone when fewer players than the cap', () => {
    assert.deepEqual(barPlayers(ranked.slice(0, 2), new Set(['b']), 4).map((p) => p.id), ['b', 'a']);
  });
});

describe('duration', () => {
  it('should show hours and minutes for a long wait', () => {
    assert.equal(duration(7 * 3600 + 40 * 60 + 5), '7h 40m');
  });

  it('should show minutes under an hour', () => {
    assert.equal(duration(12 * 60 + 30), '12m');
  });

  it('should show seconds under a minute', () => {
    assert.equal(duration(45), '45s');
  });

  it('should never go below zero', () => {
    assert.equal(duration(-5), '0s');
  });
});

describe('ordinal', () => {
  it('should name every place the way people say it', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st']);
  });
});

describe('every', () => {
  it('should say how often the bell rings in words', () => {
    assert.deepEqual([1800, 60, 12, 90, 1].map(every), ['30 minutes', '1 minute', '12 seconds', '90 seconds', '1 second']);
  });
});
