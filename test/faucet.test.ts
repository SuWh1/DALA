import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Faucet } from '../src/referee/faucet.js';
import { FakeWallet } from '../src/referee/wallet/fake.js';
import { encodeUnified } from '../src/core/unified.js';

const addr = (b: number) => encodeUnified('utest', [{ typecode: 3, data: new Uint8Array(43).fill(b) }]);
let wallet: FakeWallet;
let clock: number;
const faucet = () => new Faucet({ wallet, amountZats: 1_000_000, dailyCap: 2, ipCooldownSec: 3600, now: () => clock });

beforeEach(() => {
  wallet = new FakeWallet(addr(0x77));
  clock = 1_800_000_000;
});

describe('Faucet', () => {
  it('should queue claims and send them together in one payment', async () => {
    const f = faucet();
    assert.equal(f.request(addr(1), 'ip1').ok, true);
    assert.equal(f.request(addr(2), 'ip2').ok, true);
    await f.flush();
    const sent = wallet.sent;
    assert.equal(sent.length, 2);
    assert.equal(new Set(sent.map((t) => t.txid)).size, 1);
    assert.equal(sent[0]?.valueZats, 1_000_000);
  });

  it('should reject something that is not a testnet address', () => {
    const r = faucet().request('zs1notatestnetaddress', 'ip1');
    assert.equal(r.ok, false);
  });

  it('should give each address coins only once', () => {
    const f = faucet();
    f.request(addr(1), 'ip1');
    assert.equal(f.request(addr(1), 'ip2').ok, false);
  });

  it('should make one visitor wait before claiming again', () => {
    const f = faucet();
    f.request(addr(1), 'ip1');
    assert.equal(f.request(addr(2), 'ip1').ok, false);
    clock += 3601;
    assert.equal(f.request(addr(2), 'ip1').ok, true);
  });

  it('should stop at the daily cap and open again the next day', () => {
    const f = faucet();
    f.request(addr(1), 'ip1');
    f.request(addr(2), 'ip2');
    assert.equal(f.request(addr(3), 'ip3').ok, false);
    clock += 86_400;
    assert.equal(f.request(addr(3), 'ip3').ok, true);
  });

  it('should keep claims queued when the payment fails', async () => {
    const f = faucet();
    f.request(addr(1), 'ip1');
    wallet.send = async () => {
      throw new Error('insufficient funds');
    };
    await f.flush();
    assert.equal(f.queued, 1);
  });
});
