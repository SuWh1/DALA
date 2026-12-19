import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeUnified, encodePayoutAddress, encodeUnified, f4jumble, f4jumbleInv, payoutReceiver } from '../src/core/unified.js';

const hex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const toHex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const load = (name: string): unknown[][] => JSON.parse(readFileSync(new URL(`./vectors/${name}`, import.meta.url), 'utf8')).slice(2);

describe('F4Jumble (ZIP-316 test vectors)', () => {
  for (const [i, [normal, jumbled]] of (load('f4jumble.json') as string[][]).entries()) {
    it(`should match vector ${i}`, () => {
      assert.equal(toHex(f4jumble(hex(normal ?? ''))), jumbled);
      assert.equal(toHex(f4jumbleInv(hex(jumbled ?? ''))), normal);
    });
  }
});

describe('unified address decoding (ZIP-316 test vectors)', () => {
  const vectors = load('unified_address.json') as (string | number | null)[][];
  it('should decode every vector into its receivers and re-encode it exactly', () => {
    for (const [p2pkh, p2sh, sapling, orchard, , , ua] of vectors) {
      const { hrp, receivers } = decodeUnified(String(ua));
      const byCode = new Map(receivers.map((r) => [r.typecode, toHex(r.data)]));
      if (p2pkh) assert.equal(byCode.get(0), p2pkh);
      if (p2sh) assert.equal(byCode.get(1), p2sh);
      if (sapling) assert.equal(byCode.get(2), sapling);
      if (orchard) assert.equal(byCode.get(3), orchard);
      assert.equal(encodeUnified(hrp, receivers), ua);
    }
  });
});

describe('payout receiver', () => {
  const orchard = { typecode: 3, data: new Uint8Array(43).fill(9) };
  const sapling = { typecode: 2, data: new Uint8Array(43).fill(4) };
  const transparent = { typecode: 0, data: new Uint8Array(20).fill(1) };

  it('should pick the newest shielded receiver from a full testnet address', () => {
    const full = encodeUnified('utest', [transparent, sapling, orchard]);
    assert.ok(full.length > 200);
    assert.deepEqual(payoutReceiver(full), orchard);
  });

  it('should re-encode the payout as a short single-receiver address', () => {
    const short = encodePayoutAddress(orchard);
    assert.ok(short.startsWith('utest1') && short.length < 120, short);
    assert.deepEqual(payoutReceiver(short), orchard);
  });

  it('should turn a Sapling receiver into a plain Sapling address', () => {
    assert.ok(encodePayoutAddress(sapling).startsWith('ztestsapling1'));
  });

  it('should reject a mainnet address on testnet and a transparent-only address', () => {
    assert.throws(() => payoutReceiver(encodeUnified('u', [orchard])));
    assert.throws(() => payoutReceiver(encodeUnified('utest', [transparent])), /shielded/);
  });
});
