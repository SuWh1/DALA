import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { paymentUri, zatsToZec } from '../src/core/zip321.js';
import { encodeUnified } from '../src/core/unified.js';
import { fromBase64Url, fromUtf8 } from '../src/core/bytes.js';

const ua = encodeUnified('utest', [{ typecode: 3, data: new Uint8Array(43).fill(7) }]);

describe('zip321', () => {
  it('should format zatoshis as ZEC without trailing zeros', () => {
    assert.equal(zatsToZec(500_000), '0.005');
    assert.equal(zatsToZec(100_000_000), '1');
    assert.equal(zatsToZec(1), '0.00000001');
  });

  it('should build a payment link whose memo decodes back', () => {
    const uri = paymentUri(ua, 100_000, 'DALA1|1|ABCD|xyz');
    assert.ok(uri.startsWith(`zcash:${ua}?amount=0.001&memo=`));
    assert.equal(fromUtf8(fromBase64Url(uri.split('memo=')[1] ?? '')), 'DALA1|1|ABCD|xyz');
  });
});
