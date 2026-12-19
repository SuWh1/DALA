import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Engine, type EngineOptions } from '../src/referee/engine.js';
import { FakeWallet } from '../src/referee/wallet/fake.js';
import { encodeGame, encodeMove, type GameConfig } from '../src/core/memo.js';
import { roundAtSec } from '../src/core/game.js';
import type { OpenedMove } from '../src/core/seal.js';

const game: GameConfig = { id: 'e1', startAtSec: 1_800_000_000, turnSeconds: 600, turns: 2, minBidZats: 100_000 };
const bell = (k: number) => game.startAtSec + k * game.turnSeconds;
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

let wallet: FakeWallet;
let clock: number;
let stateFile: string;
let openCalls: number;
let openImpl: (sealed: Uint8Array) => Promise<OpenedMove>;

/** The stub seal is plain JSON so tests can say exactly what each pouch holds. */
const sealed = (turn: number, tile: number, payoutAddress: string, banner: string) =>
  enc(JSON.stringify({ tile, payoutAddress, banner, drandRound: roundAtSec(bell(turn)) }));

function engine(extra: Partial<EngineOptions> = {}): Engine {
  return new Engine({
    wallet,
    stateFile,
    revealDelaySec: 120,
    lastCallSec: 180,
    feeZats: 10_000,
    network: 'test',
    now: () => clock,
    open: (s) => {
      openCalls += 1;
      return openImpl(s);
    },
    ...extra,
  });
}

async function announce(): Promise<void> {
  clock = game.startAtSec - 3600;
  await wallet.send([{ address: await wallet.address(), amountZats: 10_000, memo: encodeGame(game) }]);
}

function bid(turn: number, tag: string, s: Uint8Array, valueZats = 200_000): void {
  wallet.receive({ memos: [encodeMove({ turn, tag, sealed: s })], valueZats, timeSec: bell(turn) - 300 });
}

beforeEach(async () => {
  wallet = new FakeWallet();
  stateFile = path.join(await mkdtemp(path.join(tmpdir(), 'dala-engine-')), 'state.json');
  openCalls = 0;
  openImpl = async (s) => JSON.parse(dec(s)) as OpenedMove;
});

describe('Engine', () => {
  it('should report no game before one is announced', async () => {
    clock = game.startAtSec;
    const s = await engine().tick();
    assert.equal(s.game, null);
    assert.equal(s.phase, 'waiting');
  });

  it('should find the announced game and tell players which turn to seal for', async () => {
    await announce();
    clock = game.startAtSec + 10;
    const s = await engine().tick();
    assert.deepEqual(s.game, game);
    assert.equal(s.phase, 'open');
    assert.deepEqual(s.seal, { turn: 1, round: roundAtSec(bell(1)), bellAtSec: bell(1) });
  });

  it('should point new moves at the following bell during last call', async () => {
    await announce();
    clock = bell(1) - 60;
    const s = await engine().tick();
    assert.equal(s.phase, 'last-call');
    assert.equal(s.seal?.turn, 2);
  });

  it('should open moves after the bell and show them without payout addresses', async () => {
    await announce();
    bid(1, 'AAAA', sealed(1, 18, 'utest1secretpayout', 'Aru'));
    clock = bell(1) + 130;
    const s = await engine().tick();
    assert.equal(s.turnsResolved, 1);
    assert.equal(s.board[18]?.owner, 'p0');
    assert.equal(s.players[0]?.banner, 'Aru');
    assert.equal(JSON.stringify(s).includes('utest1secretpayout'), false);
  });

  it('should retry later when drand cannot be reached', async () => {
    await announce();
    bid(1, 'BBBB', sealed(1, 18, 'addrA', 'Aru'));
    clock = bell(1) + 130;
    openImpl = async () => {
      throw new Error('fetch failed');
    };
    const e = engine();
    assert.equal((await e.tick()).turnsResolved, 0);
    openImpl = async (s) => JSON.parse(dec(s)) as OpenedMove;
    assert.equal((await e.tick()).turnsResolved, 1);
  });

  it('should drop a pouch that cannot be opened and move on', async () => {
    await announce();
    bid(1, 'CCCC', enc('garbage'));
    clock = bell(1) + 130;
    openImpl = async () => {
      throw new Error('sealed move is malformed');
    };
    const s = await engine().tick();
    assert.equal(s.turnsResolved, 1);
    assert.equal(s.history[0]?.moves[0]?.counted, false);
  });

  it('should pay the top three once, even across restarts', async () => {
    await announce();
    bid(1, 'DDDD', sealed(1, 18, 'addrA', 'Aru'), 300_000);
    bid(2, 'EEEE', sealed(2, 0, 'addrB', 'Bek'), 200_000);
    clock = bell(2) + 130;
    const s = await engine().tick();
    assert.equal(s.phase, 'over');
    assert.equal(s.payout?.txids.length, 1);
    await engine().tick();
    const paid = wallet.sent.filter((t) => t.kind === 'sent');
    assert.deepEqual(paid.map((t) => t.recipientAddress).sort(), ['addrA', 'addrB']);
    assert.equal(paid.find((t) => t.recipientAddress === 'addrA')?.valueZats, Math.floor((490_000 * 60) / 90));
  });

  it('should publish the viewing key once the prizes are sent', async () => {
    await announce();
    bid(1, 'FFFF', sealed(1, 18, 'addrA', 'Aru'));
    clock = bell(2) + 130;
    const s = await engine().tick();
    assert.equal(s.viewingKey?.ufvk, 'uviewtest1simulated');
  });

  it('should not open a pouch twice', async () => {
    await announce();
    bid(1, 'GGGG', sealed(1, 18, 'addrA', 'Aru'));
    clock = bell(1) + 130;
    await engine().tick();
    await engine().tick();
    assert.equal(openCalls, 1);
  });
});
