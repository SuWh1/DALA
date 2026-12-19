import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { encodeMove, parseMove, encodeGame, parseGame, newTag } from '../src/core/memo.js';
import { utf8 } from '../src/core/bytes.js';

describe('move memo', () => {
  it('should round-trip a move', () => {
    const sealed = Uint8Array.from({ length: 280 }, (_, i) => i % 251);
    assert.deepEqual(parseMove(encodeMove({ turn: 4, tag: 'K7QX', sealed })), { turn: 4, tag: 'K7QX', sealed });
  });

  it('should keep a realistic move under 512 bytes', () => {
    assert.ok(utf8(encodeMove({ turn: 16, tag: 'ABCD', sealed: new Uint8Array(330) })).length <= 512);
  });

  it('should refuse a memo over 512 bytes', () => {
    assert.throws(() => encodeMove({ turn: 1, tag: 'ABCD', sealed: new Uint8Array(400) }), /512/);
  });

  it('should ignore memos that are not moves', () => {
    for (const m of ['hi', 'DALA1|x|ABCD|AA', 'DALA1|1|abcd|AA', 'DALA1|1|ABCD|*!', 'DALA1|1|ABCD', 'DALA1|0|ABCD|AA']) assert.equal(parseMove(m), null, m);
  });

  it('should make 4-character tags', () => {
    assert.match(newTag(), /^[0-9A-HJKMNP-TV-Z]{4}$/);
  });
});

describe('game memo', () => {
  it('should round-trip the game announcement', () => {
    const g = { id: 'kz1', startAtSec: 1797740000, turnSeconds: 1800, turns: 16, minBidZats: 100000 };
    assert.deepEqual(parseGame(encodeGame(g)), g);
  });

  it('should reject a broken announcement', () => {
    assert.equal(parseGame('DALAG|kz1|x|1800|16|100000'), null);
    assert.equal(parseGame('DALAG|kz1|1|0|16|100000'), null);
  });
});
