import path from 'node:path';
import { ZingoSession } from '../referee/wallet/zingo-session.js';

export const DATA = process.env.DALA_DATA ?? path.resolve('../DALA-data');
const BIN = process.env.ZINGO_BIN ?? path.resolve('../tools/zingolib/target/release/zingolib-cli');
const SERVER = process.env.ZINGO_SERVER ?? 'https://testnet.zec.rocks:443';

export function openWallet(dir: string, viewKey?: { ufvk: string; birthday: number }): ZingoSession {
  return new ZingoSession({ bin: BIN, dataDir: dir, server: SERVER, logFile: `${dir}.log`, viewKey });
}

export async function waitSynced(w: ZingoSession, timeoutMs = 600_000): Promise<void> {
  const start = Date.now();
  let seen = 0;
  while (Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 4000));
    const pct = await w.syncPercent();
    if (pct >= 100 && (seen += 1) >= 2) return;
  }
  throw new Error('wallet did not finish syncing in time');
}

export const out = (msg: string): void => {
  process.stdout.write(msg + '\n');
};
