import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nextGame, nextGameId, parseRotation, shouldAnnounce, type Rotation } from '../src/referee/rotation.js';
import type { PublicState } from '../src/core/public.js';
import { findGame } from '../src/referee/engine.js';
import { encodeGame } from '../src/core/memo.js';

const d1 = { id: 'd1', startAtSec: 1_000_000, turnSeconds: 1800, turns: 16, minBidZats: 100_000 };
const endSec = d1.startAtSec + 16 * 1800;
const rot: Rotation = { bells: 16, turnSeconds: 1800, minBidZats: 100_000, breakSec: 1800, untilSec: endSec + 10 * 86_400 };
const paid = { txids: ['tx'], prizes: [] };
const state = (over: Partial<PublicState>): Pick<PublicState, 'phase' | 'game' | 'payout'> => ({ phase: 'over', game: d1, payout: paid, ...over });

describe('nextGame', () => {
  it('should wait while the game is still running', () => {
    assert.equal(nextGame(state({ phase: 'open' }), endSec + 7200, rot), null);
  });
  it('should wait until the prizes are paid', () => {
    assert.equal(nextGame(state({ payout: null }), endSec + 7200, rot), null);
  });
  it('should keep the results on screen for the whole break', () => {
    assert.equal(nextGame(state({}), endSec + 1799, rot), null);
  });
  it('should announce the next game after the break, starting on a round five minutes', () => {
    const now = endSec + 1800 + 17;
    const next = nextGame(state({}), now, rot);
    assert.ok(next);
    assert.equal(next.id, 'd2');
    assert.equal(next.turns, 16);
    assert.equal(next.turnSeconds, 1800);
    assert.equal(next.minBidZats, 100_000);
    assert.equal(next.startAtSec % 300, 0);
    assert.ok(next.startAtSec >= now + 300 && next.startAtSec < now + 600);
  });
  it('should stop once the next game would start after the last day', () => {
    assert.equal(nextGame(state({}), rot.untilSec, rot), null);
  });
  it('should leave the first game to ANNOUNCE when the kazan has none yet', () => {
    assert.equal(nextGame(state({ game: null, phase: 'waiting', payout: null }), endSec, rot), null);
  });
});

describe('nextGameId', () => {
  it('should count up the number at the end of the id', () => {
    assert.equal(nextGameId('d1'), 'd2');
    assert.equal(nextGameId('d9'), 'd10');
  });
  it('should add a number to an id that has none', () => {
    assert.equal(nextGameId('demo'), 'demo2');
  });
});

describe('parseRotation', () => {
  it('should read bells, minutes, minimum bid, break and last day', () => {
    assert.deepEqual(parseRotation('16|30|0.001|30|2026-12-27T20:00:00+05:00'), { bells: 16, turnSeconds: 1800, minBidZats: 100_000, breakSec: 1800, untilSec: Date.parse('2026-12-27T20:00:00+05:00') / 1000 });
  });
  it('should be off when the setting is empty', () => {
    assert.equal(parseRotation(''), null);
  });
  it('should refuse a setting it cannot read', () => {
    assert.throws(() => parseRotation('16|30|0.001|30|not a date'));
    assert.throws(() => parseRotation('0|30|0.001|30|2026-12-27T20:00:00+05:00'));
    assert.throws(() => parseRotation('200|30|0.001|30|2026-12-27T20:00:00+05:00'));
    assert.throws(() => parseRotation('16|0.5|0.001|30|2026-12-27T20:00:00+05:00'));
    assert.throws(() => parseRotation('16|30|0.001|30|2026-12-27T20:00:00'));
  });
});

describe('shouldAnnounce', () => {
  it('should post a planned game the kazan has not seen', () => {
    assert.equal(shouldAnnounce(d1, null), true);
  });
  it('should not post the same game twice', () => {
    assert.equal(shouldAnnounce(d1, d1), false);
  });
  it('should never post a game older than the one running', () => {
    assert.equal(shouldAnnounce(d1, { ...d1, id: 'd2', startAtSec: endSec + 3600 }), false);
  });
});

describe('findGame', () => {
  const memoTx = (txid: string, game: typeof d1, timeSec: number) => ({ txid, kind: 'memo-to-self', status: 'confirmed', blockHeight: 1, timeSec, valueZats: 10_000, memos: [encodeGame(game)], recipientAddress: null });
  const d2 = { ...d1, id: 'd2', startAtSec: endSec + 3600 };
  it('should follow the game that starts last', () => {
    assert.equal(findGame([memoTx('a', d1, 10), memoTx('b', d2, 20)], 30)?.game.id, 'd2');
  });
  it('should not switch back when an older game is posted again later', () => {
    assert.equal(findGame([memoTx('a', d1, 10), memoTx('b', d2, 20), memoTx('c', d1, 30)], 40)?.game.id, 'd2');
  });
});
