import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { emptyBoard, resolveTurn, standings, prizeSplit, type Move } from '../src/core/rules.js';
import { tileAt } from '../src/core/board.js';

const PEAK = tileAt(0, 0)!.index;
const mv = (player: string, tile: number, bid: number, txid = player + tile + bid): Move => ({ txid, tile, bidZats: bid, player, banner: player.toUpperCase() });

describe('resolveTurn', () => {
  it('should give an empty tile to its only bidder', () => {
    const { board, fights } = resolveTurn(emptyBoard(), [mv('ana', 5, 1000)]);
    assert.deepEqual(board[5], { owner: 'ana', strength: 1000 });
    assert.equal(fights.length, 1);
    assert.equal(fights[0]!.winner, 'ana');
  });

  it('should leave an empty tile empty when the top bids tie', () => {
    const { board } = resolveTurn(emptyBoard(), [mv('ana', 5, 1000), mv('bek', 5, 1000)]);
    assert.deepEqual(board[5], { owner: null, strength: 0 });
  });

  it('should sum several moves by the same player on one tile', () => {
    const { board } = resolveTurn(emptyBoard(), [mv('ana', 5, 600, 'a1'), mv('ana', 5, 600, 'a2'), mv('bek', 5, 1000)]);
    assert.deepEqual(board[5], { owner: 'ana', strength: 1200 });
  });

  it('should need a bid above the strength to take a held tile', () => {
    const held = resolveTurn(emptyBoard(), [mv('ana', PEAK, 1000)]).board;
    assert.equal(resolveTurn(held, [mv('bek', PEAK, 1000)]).board[PEAK]!.owner, 'ana');
    assert.deepEqual(resolveTurn(held, [mv('bek', PEAK, 1001)]).board[PEAK], { owner: 'bek', strength: 1001 });
  });

  it('should add the owner\'s new bids to the strength', () => {
    const held = resolveTurn(emptyBoard(), [mv('ana', PEAK, 1000)]).board;
    const { board } = resolveTurn(held, [mv('ana', PEAK, 500), mv('bek', PEAK, 1400)]);
    assert.deepEqual(board[PEAK], { owner: 'ana', strength: 1500 });
  });

  it('should not let two tied challengers take a tile', () => {
    const held = resolveTurn(emptyBoard(), [mv('ana', PEAK, 100)]).board;
    const { board } = resolveTurn(held, [mv('bek', PEAK, 900), mv('cem', PEAK, 900)]);
    assert.deepEqual(board[PEAK], { owner: 'ana', strength: 100 });
  });

  it('should only report fights for tiles that got bids, with every bidder listed', () => {
    const { fights } = resolveTurn(emptyBoard(), [mv('ana', 1, 10), mv('bek', 1, 20), mv('ana', 2, 5)]);
    assert.deepEqual(fights.map((f) => f.tile), [1, 2]);
    assert.deepEqual(fights[0]!.bids.map((b) => [b.player, b.total]), [['bek', 20], ['ana', 10]]);
  });

  it('should ignore moves on tiles that do not exist', () => {
    const { board, fights } = resolveTurn(emptyBoard(), [mv('ana', 99, 10), mv('ana', -1, 10)]);
    assert.equal(fights.length, 0);
    assert.ok(board.every((t) => t.owner === null));
  });

  it('should not change the board it was given', () => {
    const before = emptyBoard();
    const snapshot = JSON.stringify(before);
    resolveTurn(before, [mv('ana', 3, 10)]);
    assert.equal(JSON.stringify(before), snapshot);
  });
});

describe('standings', () => {
  it('should rank players by points, then tiles', () => {
    let board = emptyBoard();
    board = resolveTurn(board, [mv('ana', PEAK, 10), mv('bek', 1, 10), mv('bek', 2, 10), mv('cem', 3, 10)]).board;
    const names = { ana: 'Ana', bek: 'Bek', cem: 'Cem' };
    const ranked = standings(board, names);
    assert.deepEqual(ranked.map((s) => [s.player, s.points]), [['ana', 3], ['bek', 2], ['cem', 1]]);
  });

  it('should leave out players who hold nothing', () => {
    assert.deepEqual(standings(emptyBoard(), { ana: 'Ana' }), []);
  });
});

describe('prizeSplit', () => {
  it('should split 60/30/10 between the top three after the fee', () => {
    const shares = prizeSplit(1_000_000, ['a', 'b', 'c', 'd'], 40_000);
    assert.deepEqual(shares.map((s) => s.player), ['a', 'b', 'c']);
    assert.deepEqual(shares.map((s) => s.zats), [576_000, 288_000, 96_000]);
  });

  it('should give everything to a lone winner', () => {
    assert.deepEqual(prizeSplit(500_000, ['a'], 20_000), [{ player: 'a', zats: 480_000 }]);
  });

  it('should pay nothing when the pot does not cover the fee', () => {
    assert.deepEqual(prizeSplit(10_000, ['a', 'b'], 20_000), []);
  });
});
