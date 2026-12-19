import path from 'node:path';
import { encodeGame } from '../core/memo.js';
import { zatsToZec } from '../core/zip321.js';
import { DATA, openWallet, out, waitSynced } from './common.js';

const USAGE = `usage:
  npm run vault -- address
  npm run vault -- balance
  npm run vault -- announce <id> <start ISO time> <minutes per bell> <bells> <min bid in TAZ>
  npm run vault -- fund <TAZ per note> <notes each> <address...>
  npm run vault -- ufvk
Stop the referee first: two programs must not open the same wallet.`;

const toZats = (taz: string): number => {
  const z = Math.round(Number(taz) * 1e8);
  if (!Number.isSafeInteger(z) || z <= 0) throw new Error(`bad amount: ${taz}`);
  return z;
};

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd) return out(USAGE);
  const w = openWallet(path.join(DATA, process.env.VAULT_NAME ?? 'vault'));
  try {
    if (cmd === 'address') return out(await w.address());
    await waitSynced(w);
    if (cmd === 'balance') {
      const b = (await w.run('spendable_balance')) as { spendable_balance?: number };
      return out(`spendable ${zatsToZec(b.spendable_balance ?? 0)} TAZ`);
    }
    if (cmd === 'announce') {
      const [id, start, minutes, bells, minTaz] = args;
      if (!id || !start || !minutes || !bells || !minTaz) return out(USAGE);
      const startAtSec = Math.floor(new Date(start).getTime() / 1000);
      if (!Number.isFinite(startAtSec)) throw new Error('bad start time');
      const memo = encodeGame({ id, startAtSec, turnSeconds: Math.round(Number(minutes) * 60), turns: Number(bells), minBidZats: toZats(minTaz) });
      const txids = await w.send([{ address: await w.address(), amountZats: 10_000, memo }]);
      return out(`announced ${memo}\ntx ${txids.join(' ')}`);
    }
    if (cmd === 'fund') {
      const [taz, notes, ...addresses] = args;
      if (!taz || !notes || addresses.length === 0) return out(USAGE);
      const recipients = addresses.flatMap((address) => Array.from({ length: Number(notes) }, () => ({ address, amountZats: toZats(taz) })));
      return out(`funded ${(await w.send(recipients)).join(' ')}`);
    }
    if (cmd === 'ufvk') {
      const k = await w.viewingKey();
      return out(`${k.ufvk}\nbirthday ${k.birthday}`);
    }
    out(USAGE);
  } finally {
    await w.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`vault: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
