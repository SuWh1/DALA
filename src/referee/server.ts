import http from 'node:http';
import path from 'node:path';
import { Engine } from './engine.js';
import { Faucet } from './faucet.js';
import { log } from './log.js';
import { startSimulation } from './simulate.js';
import { ZingoSession } from './wallet/zingo-session.js';
import { unsealMove } from '../core/seal.js';
import { encodeGame, type GameConfig } from '../core/memo.js';
import { nextGame, parseRotation, shouldAnnounce } from './rotation.js';
import { waitSynced } from '../cli/common.js';
import type { Wallet } from './wallet/types.js';

const num = (key: string, fallback: number): number => {
  const v = Number(process.env[key] ?? fallback);
  if (!Number.isFinite(v) || v < 0) throw new Error(`${key} must be a non-negative number`);
  return v;
};

const cfg = {
  port: num('PORT', 8787),
  data: process.env.DALA_DATA ?? path.resolve('../DALA-data'),
  bin: process.env.ZINGO_BIN ?? path.resolve('../tools/zingolib/target/release/zingolib-cli'),
  server: process.env.ZINGO_SERVER ?? 'https://testnet.zec.rocks:443',
  simulate: process.env.SIMULATE === '1',
  revealDelaySec: num('REVEAL_DELAY', 150),
  lastCallSec: num('LAST_CALL', 180),
  feeZats: num('PAYOUT_FEE', 30_000),
  faucetZats: num('FAUCET_ZATS', 1_000_000),
  faucetCap: num('FAUCET_CAP', 0),
  tickMs: num('TICK_MS', 8000),
  walletMaxAgeMs: num('WALLET_MAX_AGE_MS', 15 * 60_000),
  announce: process.env.ANNOUNCE ?? '',
  rotate: process.env.ROTATE ?? '',
  vault: process.env.VAULT_NAME ?? 'vault',
};

/** ANNOUNCE="id|2026-12-20T13:00:00+05:00|30|16|0.001" posts that game once, if the kazan has not already. */
function plannedGame(spec: string): GameConfig | null {
  if (!spec) return null;
  const [id, start, minutes, bells, minTaz] = spec.split('|');
  const game = { id: id ?? '', startAtSec: Math.floor(new Date(start ?? '').getTime() / 1000), turnSeconds: Math.round(Number(minutes) * 60), turns: Number(bells), minBidZats: Math.round(Number(minTaz) * 1e8) };
  encodeGame(game);
  return game;
}

const MAX_BODY = 2048;
const nowSec = (): number => Math.floor(Date.now() / 1000);

function clientIp(req: http.IncomingMessage): string {
  const h = (k: string): string | undefined => {
    const v = req.headers[k];
    return (Array.isArray(v) ? v[0] : v)?.split(',')[0]?.trim();
  };
  return h('x-real-ip') ?? h('x-vercel-forwarded-for') ?? h('x-forwarded-for') ?? h('cf-connecting-ip') ?? req.socket.remoteAddress ?? 'unknown';
}

function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const parsed: unknown = JSON.parse(body || '{}');
        resolve(typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {});
      } catch {
        reject(new Error('body is not JSON'));
      }
    });
    req.on('error', reject);
  });
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'x-content-type-options': 'nosniff',
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function main(): Promise<void> {
  const sim = cfg.simulate ? await startSimulation() : null;
  const wallet: Wallet = sim?.wallet ?? new ZingoSession({ bin: cfg.bin, dataDir: path.join(cfg.data, cfg.vault), server: cfg.server, logFile: path.join(cfg.data, `${cfg.vault}-cli.log`), maxChildAgeMs: cfg.walletMaxAgeMs });
  const engine = new Engine({
    wallet,
    stateFile: path.join(cfg.data, cfg.simulate ? 'sim-state.json' : `referee-${cfg.vault}.json`),
    revealDelaySec: cfg.simulate ? 4 : cfg.revealDelaySec,
    lastCallSec: cfg.simulate ? 15 : cfg.lastCallSec,
    feeZats: cfg.feeZats,
    network: 'test',
    now: nowSec,
    open: (sealed) => unsealMove(sealed, 'test'),
    faucet: cfg.faucetCap > 0,
    simulated: cfg.simulate,
  });
  if (wallet instanceof ZingoSession) {
    log.info('syncing the kazan wallet');
    await waitSynced(wallet, 180_000).catch((err: unknown) => log.error('sync check did not finish, starting anyway', err));
  }
  const planned = cfg.simulate ? null : plannedGame(cfg.announce);
  let announced = false;
  const rotation = cfg.simulate ? null : parseRotation(cfg.rotate);
  let rotatedTo: string | null = null;
  let pending: GameConfig | null = null;
  const faucet = new Faucet({ wallet, amountZats: cfg.faucetZats, dailyCap: cfg.faucetCap, ipCooldownSec: 6 * 3600, now: nowSec });

  let snapshot: Record<string, unknown> | null = null;
  let busy = false;
  const tick = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      await sim?.step(engine.snapshot());
      const snap = await engine.tick();
      snapshot = { ...snap };
      if (planned && !announced && shouldAnnounce(planned, snap.game)) {
        await wallet.send([{ address: snap.vaultAddress, amountZats: 10_000, memo: encodeGame(planned) }]);
        announced = true;
        log.info('game announced', planned);
      }
      if (pending && snap.game?.id === pending.id) pending = null;
      // zingolib-cli can time out after broadcasting, so a retry reuses the same start time instead of picking a new one
      const next = pending ?? (rotation ? nextGame(snap, nowSec(), rotation) : null);
      // shortcut: a restart in the seconds before the kazan sees its own memo can post the next game twice; the newest wins
      if (next && next.id !== rotatedTo) {
        pending = next;
        await wallet.send([{ address: snap.vaultAddress, amountZats: 10_000, memo: encodeGame(next) }]);
        rotatedTo = next.id;
        log.info('next game announced', next);
      }
      if (cfg.faucetCap > 0) await faucet.flush();
    } catch (err: unknown) {
      log.error('tick failed', err);
    } finally {
      busy = false;
    }
  };
  await tick();
  setInterval(() => void tick(), cfg.simulate ? 2000 : cfg.tickMs);

  const server = http.createServer((req, res) => {
    const url = (req.url ?? '/').split('?')[0];
    if (req.method === 'OPTIONS') return send(res, 204, '');
    if (req.method === 'GET' && url === '/api/state') return snapshot ? send(res, 200, { ...snapshot, nowSec: nowSec() }) : send(res, 503, { error: 'The referee is waking up.' });
    if (req.method === 'GET' && url === '/api/health') return send(res, 200, { ok: true, ready: snapshot !== null });
    if (req.method === 'POST' && url === '/api/coins') {
      readJson(req)
        .then((body) => {
          const address = typeof body.address === 'string' ? body.address.trim() : '';
          const reply = faucet.request(address, clientIp(req));
          send(res, reply.ok ? 200 : 400, reply);
        })
        .catch((err: unknown) => send(res, 400, { ok: false, error: err instanceof Error ? err.message : 'bad request' }));
      return;
    }
    if (sim && req.method === 'POST' && url === '/api/sim/pay') {
      readJson(req)
        .then((body) => {
          const memo = typeof body.memo === 'string' ? body.memo : '';
          const zats = Number(body.zats);
          if (!memo || !Number.isInteger(zats) || zats <= 0) return send(res, 400, { ok: false, error: 'memo and zats are required' });
          sim.pay(memo, zats);
          send(res, 200, { ok: true });
        })
        .catch((err: unknown) => send(res, 400, { ok: false, error: err instanceof Error ? err.message : 'bad request' }));
      return;
    }
    send(res, 404, { error: 'not found' });
  });
  server.listen(cfg.port, () => log.info(`referee listening on :${cfg.port}`, { simulate: cfg.simulate }));

  const stop = async (): Promise<void> => {
    server.close();
    if (wallet instanceof ZingoSession) await wallet.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}

main().catch((err: unknown) => {
  log.error('referee failed to start', err);
  process.exit(1);
});
