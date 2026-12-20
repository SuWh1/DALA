import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { restoreArgs, ZingoSession } from '../src/referee/wallet/zingo-session.js';

const FAKE = path.join(import.meta.dirname, 'fixtures', 'fake-zingo.sh');

describe('ZingoSession', () => {
  it('should start a fresh wallet process after a command times out', async () => {
    const z = new ZingoSession({ bin: FAKE, dataDir: '/nonexistent', server: 'none', logFile: '/dev/null' });
    await assert.rejects(z.run('hang', 300), /timed out/);
    assert.deepEqual(await z.run('ping', 3000), { ok: true });
    await z.close();
  });

  it('should restore from a viewing key only when the wallet file does not exist yet', () => {
    const key = { ufvk: 'uviewtest1abc', birthday: 42 };
    assert.deepEqual(restoreArgs(key, false), ['--viewkey', 'uviewtest1abc', '--birthday', '42']);
    assert.deepEqual(restoreArgs(key, true), []);
    assert.deepEqual(restoreArgs(undefined, false), []);
  });

  it('should read from a fresh wallet process once the old one has run too long', async () => {
    const z = new ZingoSession({ bin: FAKE, dataDir: '/nonexistent', server: 'none', logFile: '/dev/null', maxChildAgeMs: 200 });
    const first = (await z.run('pid', 3000)) as { pid: number };
    await new Promise((r) => setTimeout(r, 300));
    await z.transfers().catch(() => undefined);
    const second = (await z.run('pid', 3000)) as { pid: number };
    assert.notEqual(second.pid, first.pid);
    await z.close();
  });

  it('should keep the same wallet process while it is young', async () => {
    const z = new ZingoSession({ bin: FAKE, dataDir: '/nonexistent', server: 'none', logFile: '/dev/null', maxChildAgeMs: 60_000 });
    const first = (await z.run('pid', 3000)) as { pid: number };
    await z.transfers().catch(() => undefined);
    const second = (await z.run('pid', 3000)) as { pid: number };
    assert.equal(second.pid, first.pid);
    await z.close();
  });
});
