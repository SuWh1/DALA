import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { packMove, unpackMove, sealMove, unsealMove, drandRoundAt, cleanBanner } from '../src/core/seal.js';
import { encodeUnified } from '../src/core/unified.js';
import { encodeMove } from '../src/core/memo.js';
import { utf8 } from '../src/core/bytes.js';

const orchard = { typecode: 3, data: new Uint8Array(43).fill(5) };
const SHORT = encodeUnified('utest', [orchard]);
const FULL = encodeUnified('utest', [{ typecode: 0, data: new Uint8Array(20) }, { typecode: 2, data: new Uint8Array(43).fill(1) }, orchard, { typecode: 4, data: new Uint8Array(43).fill(8) }]);

describe('move packing', () => {
  it('should round-trip tile, banner and payout receiver', () => {
    const packed = packMove({ tile: 18, banner: 'Айдос', payoutAddress: SHORT });
    assert.deepEqual(unpackMove(packed), { tile: 18, banner: 'Айдос', payoutAddress: SHORT });
  });

  it('should keep only the newest shielded receiver of a long address', () => {
    const out = unpackMove(packMove({ tile: 1, banner: 'Bek', payoutAddress: FULL }));
    assert.equal(out.payoutAddress, encodeUnified('utest', [{ typecode: 4, data: new Uint8Array(43).fill(8) }]));
  });

  it('should clean banner names', () => {
    assert.equal(cleanBanner('  Zhan  Bota!!<script>  '), 'Zhan Bota scri');
    assert.equal(cleanBanner('   '), 'Rider');
    assert.equal(cleanBanner('Қасым-хан_1'), 'Қасым-хан_1');
  });

  it('should refuse a tile number that does not fit', () => {
    assert.throws(() => packMove({ tile: 300, banner: 'x', payoutAddress: SHORT }), /tile/);
  });
});

describe('sealing with drand', () => {
  it('should fit a sealed move with a long banner and a 4-receiver address in one memo', async () => {
    const round = await drandRoundAt(Date.now() + 120_000);
    const sealed = await sealMove({ tile: 36, banner: 'Qwertyuiopasdf', payoutAddress: FULL }, round);
    const size = utf8(encodeMove({ turn: 99, tag: 'ABCD', sealed })).length;
    assert.ok(size <= 512, `memo is ${size} bytes`);
  });

  it('should open a move after its round and refuse before', async () => {
    const now = await drandRoundAt(Date.now());
    const past = await sealMove({ tile: 7, banner: 'Ana', payoutAddress: SHORT }, now - 2);
    assert.deepEqual(await unsealMove(past), { tile: 7, banner: 'Ana', payoutAddress: SHORT, drandRound: now - 2 });
    const future = await sealMove({ tile: 7, banner: 'Ana', payoutAddress: SHORT }, now + 1000);
    await assert.rejects(unsealMove(future));
  });
});
