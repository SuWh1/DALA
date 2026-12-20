import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { encodeMove, newTag } from '../core/memo.js';
import type { PublicState } from '../core/public.js';
import { roundAtSec } from '../core/game.js';
import { bellAt } from '../core/schedule.js';
import { sealMove } from '../core/seal.js';
import { chooseBid, chooseTile } from '../referee/bot-brain.js';
import { DATA, openWallet, out, waitSynced } from './common.js';
import type { ZingoSession } from '../referee/wallet/zingo-session.js';

const REFEREE = process.env.REFEREE_URL ?? 'http://localhost:8787';
const MOVE_CHANCE = Number(process.env.BOT_CHANCE ?? 0.75);
const STAY = process.env.BOT_STAY === '1';
const USAGE = 'usage:\n  npm run bot -- create <name...>\n  npm run bot -- run <name...>';

interface Rider {
  name: string;
  banner: string;
  wallet: ZingoSession;
  address: string;
  moved: Set<string>;
}

const dirOf = (name: string): string => path.join(DATA, 'bots', name.toLowerCase());
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function fetchState(): Promise<PublicState | null> {
  try {
    const res = await fetch(`${REFEREE}/api/state`);
    return res.ok ? ((await res.json()) as PublicState) : null;
  } catch {
    return null;
  }
}

async function ride(r: Rider, s: PublicState): Promise<void> {
  const seal = s.seal;
  if (!s.game || !seal) return;
  const key = `${s.game.id}:${seal.turn}`;
  if (r.moved.has(key)) return;
  r.moved.add(key);
  if (Math.random() > MOVE_CHANCE) return out(`${r.banner} rests this bell`);
  const tile = chooseTile(s, r.banner);
  const zats = chooseBid(s, tile, s.game.minBidZats);
  const sealed = await sealMove({ tile, banner: r.banner, payoutAddress: r.address }, roundAtSec(bellAt(s.game, seal.turn)));
  const memo = encodeMove({ turn: seal.turn, tag: newTag(), sealed });
  try {
    const txids = await r.wallet.send([{ address: s.vaultAddress, amountZats: zats, memo }]);
    out(`${r.banner} sealed a move for bell ${seal.turn}: ${txids[0]}`);
  } catch (err: unknown) {
    r.moved.delete(key);
    out(`${r.banner} could not send: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main(): Promise<void> {
  const [cmd, ...names] = process.argv.slice(2);
  if (!cmd || names.length === 0) return out(USAGE);
  await mkdir(path.join(DATA, 'bots'), { recursive: true });
  const riders: Rider[] = [];
  for (const name of names) {
    const wallet = openWallet(dirOf(name));
    riders.push({ name, banner: `Bot ${name}`, wallet, address: await wallet.address(), moved: new Set() });
  }
  if (cmd === 'create') {
    for (const r of riders) out(`${r.banner} ${r.address}`);
    await Promise.all(riders.map((r) => r.wallet.close()));
    return;
  }
  if (cmd !== 'run') return out(USAGE);
  await Promise.all(riders.map((r) => waitSynced(r.wallet)));
  out(`riding: ${riders.map((r) => r.banner).join(', ')}`);
  for (;;) {
    const s = await fetchState();
    if (!STAY && s?.phase === 'over' && s.game && s.turnsResolved >= s.game.turns) break;
    if (s) for (const r of riders) await ride(r, s);
    await sleep(15_000);
  }
  await Promise.all(riders.map((r) => r.wallet.close()));
}

main().catch((err: unknown) => {
  process.stderr.write(`bot: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
