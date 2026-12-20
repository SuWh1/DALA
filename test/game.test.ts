import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { replay, roundAtSec, type Incoming, type ReplayInput } from '../src/core/game.js';
import { encodeMove, type GameConfig } from '../src/core/memo.js';
import type { OpenedMove } from '../src/core/seal.js';

const game: GameConfig = { id: 't1', startAtSec: 1_800_000_000, turnSeconds: 600, turns: 3, minBidZats: 100_000 };
const bell = (k: number) => game.startAtSec + k * game.turnSeconds;
const REVEAL = 120;

let n = 0;
function move(turn: number, tag: string, opts: Partial<Incoming> = {}): Incoming {
  n += 1;
  return {
    txid: opts.txid ?? `tx${n}`,
    timeSec: opts.timeSec === undefined ? bell(turn) - 300 : opts.timeSec,
    confirmed: opts.confirmed ?? true,
    valueZats: opts.valueZats ?? 200_000,
    memo: opts.memo ?? encodeMove({ turn, tag, sealed: new Uint8Array([1, 2, 3]) }),
  };
}
const open = (turn: number, tile: number, payoutAddress: string, banner: string): OpenedMove => ({ tile, banner, payoutAddress, drandRound: roundAtSec(bell(turn)) });

function input(incoming: Incoming[], opened: [string, OpenedMove | null][], nowSec: number): ReplayInput {
  return { game, announcedAtSec: game.startAtSec - 3600, incoming, opened: new Map(opened), nowSec, revealDelaySec: REVEAL, feeZats: 10_000 };
}

describe('replay', () => {
  it('should resolve nothing before the first bell has been revealed', () => {
    const r = replay(input([], [], bell(1) + REVEAL - 1));
    assert.equal(r.turnsResolved, 0);
    assert.equal(r.potZats, 0);
    assert.equal(r.over, false);
  });

  it('should put a revealed move on the board and its coins in the pot', () => {
    const m = move(1, 'AAAA');
    const r = replay(input([m], [[m.txid, open(1, 18, 'addrA', 'Aru')]], bell(1) + REVEAL));
    assert.equal(r.turnsResolved, 1);
    assert.deepEqual(r.board[18], { owner: 'addrA', strength: 200_000 });
    assert.equal(r.potZats, 200_000);
    assert.equal(r.history[0]?.moves[0]?.counted, true);
    assert.equal(r.players.addrA?.banner, 'Aru');
  });

  it('should count a payment the wallet lists twice only once', () => {
    const m = move(1, 'DXPE');
    const r = replay(input([m, { ...m }], [[m.txid, open(1, 18, 'addrA', 'Aru')]], bell(1) + REVEAL));
    assert.equal(r.potZats, 200_000);
    assert.equal(r.board[18]?.strength, 200_000);
  });

  it('should keep a move mined after its bell off the board but in the pot', () => {
    const m = move(1, 'BBBB', { timeSec: bell(1) + 5 });
    const r = replay(input([m], [[m.txid, open(1, 18, 'addrA', 'Aru')]], bell(1) + REVEAL));
    assert.equal(r.board[18]?.owner, null);
    assert.equal(r.potZats, 200_000);
    assert.equal(r.history[0]?.moves[0]?.counted, false);
  });

  it('should ignore a move below the minimum bid on the board', () => {
    const m = move(1, 'CCCC', { valueZats: 50_000 });
    const r = replay(input([m], [[m.txid, open(1, 18, 'addrA', 'Aru')]], bell(1) + REVEAL));
    assert.equal(r.board[18]?.owner, null);
    assert.equal(r.potZats, 50_000);
  });

  it('should ignore a move sealed to the wrong drand round', () => {
    const m = move(1, 'DDDD');
    const wrong = { ...open(1, 18, 'addrA', 'Aru'), drandRound: roundAtSec(bell(2)) };
    const r = replay(input([m], [[m.txid, wrong]], bell(1) + REVEAL));
    assert.equal(r.board[18]?.owner, null);
  });

  it('should ignore a move that could not be opened', () => {
    const m = move(1, 'EEEE');
    const r = replay(input([m], [[m.txid, null]], bell(1) + REVEAL));
    assert.equal(r.turnsResolved, 1);
    assert.equal(r.board.every((t) => t.owner === null), true);
  });

  it('should wait for every move of a turn to be opened and ask for the missing ones', () => {
    const a = move(1, 'FFFF');
    const b = move(1, 'GGGG');
    const r = replay(input([a, b], [[a.txid, open(1, 3, 'addrA', 'Aru')]], bell(1) + REVEAL));
    assert.equal(r.turnsResolved, 0);
    assert.deepEqual(r.needOpen.map((x) => x.txid), [b.txid]);
  });

  it('should not ask to open moves whose bell has not rung', () => {
    const m = move(2, 'HHHH');
    const r = replay(input([m], [], bell(1) + REVEAL));
    assert.deepEqual(r.needOpen, []);
  });

  it('should leave out moves received before the game was announced', () => {
    const m = move(1, 'JJJJ', { timeSec: game.startAtSec - 7200 });
    const r = replay(input([m], [[m.txid, open(1, 18, 'addrA', 'Aru')]], bell(1) + REVEAL));
    assert.equal(r.potZats, 0);
    assert.equal(r.history[0]?.moves.length ?? 0, 0);
  });

  it('should count unconfirmed moves as sealed pouches but not in the pot', () => {
    const m = move(1, 'KKKK', { confirmed: false, timeSec: null });
    const r = replay(input([m], [], bell(1) - 100));
    assert.deepEqual(r.sealedByTurn[1], ['KKKK']);
    assert.equal(r.potZats, 0);
  });

  it('should take the newest banner a player used', () => {
    const a = move(1, 'MMMM');
    const b = move(2, 'NNNN');
    const r = replay(input([a, b], [[a.txid, open(1, 3, 'addrA', 'Aru')], [b.txid, open(2, 4, 'addrA', 'Aru Khan')]], bell(2) + REVEAL));
    assert.equal(r.players.addrA?.banner, 'Aru Khan');
    assert.equal(r.players.addrA?.color, 0);
  });

  it('should finish after the last bell and split the pot among the top three', () => {
    const a = move(1, 'PPPP', { valueZats: 300_000 });
    const b = move(2, 'QQQQ', { valueZats: 200_000 });
    const c = move(3, 'RRRR', { valueZats: 100_000 });
    const opened: [string, OpenedMove][] = [[a.txid, open(1, 18, 'addrA', 'Aru')], [b.txid, open(2, 0, 'addrB', 'Bek')], [c.txid, open(3, 1, 'addrC', 'Cyra')]];
    const r = replay(input([a, b, c], opened, bell(3) + REVEAL));
    assert.equal(r.over, true);
    assert.equal(r.turnsResolved, 3);
    assert.equal(r.potZats, 600_000);
    assert.deepEqual(r.prizes.map((p) => p.player), ['addrA', 'addrB', 'addrC']);
    assert.equal(r.prizes[0]?.zats, Math.floor((590_000 * 60) / 100));
  });
});

describe('roundAtSec', () => {
  it('should match the quicknet schedule of one round every 3 seconds', () => {
    assert.equal(roundAtSec(1692803367), 1);
    assert.equal(roundAtSec(1692803370), 2);
    assert.equal(roundAtSec(1692803372), 2);
  });
});
