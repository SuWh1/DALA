import path from 'node:path';
import { createHash } from 'node:crypto';
import { replay, type Incoming, type Replay } from '../core/game.js';
import { bellAt } from '../core/schedule.js';
import { unsealMove, type OpenedMove } from '../core/seal.js';
import { zatsToZec } from '../core/zip321.js';
import { findGame } from '../referee/engine.js';
import { isConfirmed } from '../referee/wallet/types.js';
import { DATA, openWallet, out, waitSynced } from './common.js';

const USAGE = 'usage: npm run verify -- <viewing key> <birthday>';
const FEE_ZATS = Number(process.env.PAYOUT_FEE ?? 30_000);

async function main(): Promise<void> {
  const [ufvk, birthday] = process.argv.slice(2);
  if (!ufvk || !birthday || !/^uview/.test(ufvk)) return out(USAGE);
  const dir = path.join(DATA, `verify-${createHash('sha256').update(ufvk).digest('hex').slice(0, 12)}`);
  const w = openWallet(dir, { ufvk, birthday: Number(birthday) });
  try {
    out('syncing a watch-only copy of the kazan...');
    await waitSynced(w);
    const transfers = await w.transfers();
    const announced = findGame(transfers, Math.floor(Date.now() / 1000));
    if (!announced) return out('No DALA game found under this key.');
    const { game } = announced;
    out(`game ${game.id}: ${game.turns} bells of ${game.turnSeconds / 60} min, min bid ${zatsToZec(game.minBidZats)} TAZ`);
    const incoming: Incoming[] = transfers
      .filter((t) => t.kind === 'received')
      .map((t) => ({ txid: t.txid, timeSec: t.timeSec, confirmed: isConfirmed(t), valueZats: t.valueZats, memo: t.memos.join('') }));
    const opened = new Map<string, OpenedMove | null>();
    const nowSec = bellAt(game, game.turns) + 3600;
    const run = (): Replay => replay({ game, announcedAtSec: announced.atSec, incoming, opened, nowSec, revealDelaySec: 0, feeZats: FEE_ZATS });
    let r = run();
    while (r.needOpen.length > 0) {
      for (const n of r.needOpen) opened.set(n.txid, await unsealMove(n.sealed).catch(() => null));
      r = run();
    }
    out(`\n${r.history.reduce((n, h) => n + h.moves.length, 0)} bids over ${r.turnsResolved} bells, kazan ${zatsToZec(r.potZats)} TAZ\n`);
    r.standings.forEach((s, i) => out(`${String(i + 1).padStart(2)}. ${s.banner.padEnd(14)} ${String(s.points).padStart(3)} pt${s.points === 1 ? ' ' : 's'}  ${s.tiles} tile${s.tiles === 1 ? '' : 's'}`));
    const sent = transfers.filter((t) => t.kind === 'sent' && t.memos.some((m) => m.startsWith(`DALA ${game.id}:`)));
    out('\nprizes the rules give vs. prizes the kazan sent:');
    let ok = r.prizes.length > 0 || sent.length === 0;
    for (const p of r.prizes) {
      const paid = sent.find((t) => t.recipientAddress === p.player);
      const match = paid?.valueZats === p.zats;
      ok = ok && match;
      out(`  ${(r.players[p.player]?.banner ?? '?').padEnd(14)} owed ${zatsToZec(p.zats).padEnd(12)} sent ${paid ? zatsToZec(paid.valueZats) : 'nothing'}  ${match ? 'MATCH' : 'MISMATCH'}`);
    }
    out(ok ? '\nEvery prize matches the public rules.' : '\nSomething does not match. Look at the lines above.');
    if (!ok) process.exitCode = 2;
  } finally {
    await w.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`verify: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
