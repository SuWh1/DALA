import { expand } from '../core/envelope.js';
import { replay, roundAtSec, type Incoming, type Replay } from '../core/game.js';
import { parseGame, parseMove, type GameConfig } from '../core/memo.js';
import { bellAt } from '../core/schedule.js';
import type { PublicState } from '../core/public.js';
import type { OpenedMove } from '../core/seal.js';
import { log } from './log.js';
import { toPublic } from './public-state.js';
import { loadState, saveState } from './store.js';
import { isConfirmed, type Transfer, type Wallet } from './wallet/types.js';

export interface EngineOptions {
  wallet: Wallet;
  stateFile: string;
  revealDelaySec: number;
  lastCallSec: number;
  feeZats: number;
  network: 'test' | 'main';
  now: () => number;
  open: (sealed: Uint8Array) => Promise<OpenedMove>;
  faucet?: boolean;
  simulated?: boolean;
  settleSec?: number;
  roundOf?: (sealed: Uint8Array) => number;
}

interface Payout {
  status: 'sending' | 'sent';
  txids: string[];
  prizes: { player: string; zats: number }[];
  unpaid?: { player: string; zats: number }[];
  uncertain?: { player: string; zats: number }[];
  atSec: number;
}

interface Saved {
  gameKey: string | null;
  opened: Record<string, OpenedMove | null>;
  payout: Payout | null;
  viewingKey: { ufvk: string; birthday: number } | null;
}

interface Announced {
  game: GameConfig;
  atSec: number;
}

const RETRYABLE = /fetch|network|ECONN|ENOTFOUND|EAI_AGAIN|timed? ?out|too early|socket|\b(5\d\d|404|429)\b/i;
const NOT_BROADCAST = /insufficient|not enough|invalid|could not parse|unknown address|not a valid|checksum|decode/i;
const DEFAULT_SETTLE_SEC = 240;
const PLACES = ['1st', '2nd', '3rd'];

const fresh = (gameKey: string | null): Saved => ({ gameKey, opened: {}, payout: null, viewingKey: null });

const gameKey = (g: GameConfig): string => `${g.id}:${g.startAtSec}`;

const prizeMemoPrefix = (id: string): string => `DALA ${id}:`;

const sentPrizeTxids = (transfers: Transfer[], game: GameConfig): string[] => [
  ...new Set(transfers.filter((t) => t.kind === 'sent' && t.memos.some((m) => m.startsWith(prizeMemoPrefix(game.id)))).map((t) => t.txid)),
];

/** The newest game wins; a repeated announcement of that same game keeps its first time so no pouch is dropped. */
export function findGame(transfers: Transfer[], nowSec: number): Announced | null {
  const found = transfers
    .filter((t) => t.kind === 'memo-to-self')
    .flatMap((t) => t.memos.map((m) => parseGame(m)).filter((g): g is GameConfig => g !== null).map((game) => ({ game, atSec: t.timeSec ?? nowSec })));
  const newest = [...found].sort((a, b) => b.game.startAtSec - a.game.startAtSec || b.atSec - a.atSec)[0];
  if (!newest) return null;
  const same = found.filter((f) => gameKey(f.game) === gameKey(newest.game));
  return { game: newest.game, atSec: Math.min(...same.map((f) => f.atSec)) };
}

function sealedFor(sealed: Uint8Array, round: number, roundOf = (s: Uint8Array): number => expand(s).round): boolean {
  try {
    return roundOf(sealed) === round;
  } catch {
    return false;
  }
}

const toIncoming = (t: Transfer): Incoming => ({ txid: t.txid, timeSec: t.timeSec, confirmed: isConfirmed(t), valueZats: t.valueZats, memo: t.memos.join('') });

/** Watches the vault, opens pouches after each bell, pays the winners once, and keeps a public snapshot. */
export class Engine {
  private saved: Saved | null = null;
  private vault: string | null = null;
  private last: PublicState | null = null;

  constructor(private readonly o: EngineOptions) {}

  snapshot(): PublicState | null {
    return this.last;
  }

  async tick(): Promise<PublicState> {
    this.saved ??= (await loadState<Saved>(this.o.stateFile)) ?? fresh(null);
    this.vault ??= await this.o.wallet.address();
    const transfers = await this.o.wallet.transfers();
    const nowSec = this.o.now();
    const announced = findGame(transfers, nowSec);
    if (!announced && this.saved.gameKey !== null) return this.last ?? this.publish(nowSec, null, null, this.saved);
    const key = announced ? gameKey(announced.game) : null;
    let s = this.saved.gameKey === key ? this.saved : await this.commit(fresh(key));
    let r: Replay | null = null;

    if (announced) {
      const { game } = announced;
      const incoming = transfers.filter((t) => t.kind === 'received').map(toIncoming);
      const run = (opened: Saved['opened']): Replay =>
        replay({ game, announcedAtSec: announced.atSec, incoming, opened: new Map(Object.entries(opened)), nowSec, revealDelaySec: this.o.revealDelaySec, feeZats: this.o.feeZats });
      r = run(s.opened);
      while (r.needOpen.length > 0) {
        const opened = await this.openAll(s.opened, r.needOpen, game);
        if (Object.keys(opened).length === Object.keys(s.opened).length) break;
        s = await this.commit({ ...s, opened });
        r = run(s.opened);
      }
      if (r.over && !s.payout && this.settled(incoming, game, nowSec)) s = await this.commit(await this.pay(s, r, game));
      if (s.payout?.status === 'sending') {
        // zingolib-cli can time out after it has already broadcast the prize transaction
        const txids = sentPrizeTxids(transfers, game);
        if (txids.length > 0) s = await this.commit({ ...s, payout: { ...s.payout, status: 'sent', txids } });
      }
      if (s.payout?.status === 'sent' && !s.viewingKey) {
        try {
          s = await this.commit({ ...s, viewingKey: await this.o.wallet.viewingKey() });
        } catch (err: unknown) {
          log.error('viewing key export failed, will retry', err);
        }
      }
    }
    return this.publish(nowSec, announced, r, s);
  }

  private publish(nowSec: number, announced: Announced | null, r: Replay | null, s: Saved): PublicState {
    this.last = toPublic({
      network: this.o.network,
      vaultAddress: this.vault ?? '',
      nowSec,
      lastCallSec: this.o.lastCallSec,
      faucet: this.o.faucet ?? false,
      simulated: this.o.simulated ?? false,
      game: announced?.game ?? null,
      announcedAtSec: announced?.atSec ?? null,
      replay: r,
      payout: s.payout?.status === 'sent' ? s.payout : null,
      viewingKey: s.viewingKey,
    });
    return this.last;
  }

  private async commit(s: Saved): Promise<Saved> {
    await saveState(this.o.stateFile, s);
    this.saved = s;
    return s;
  }

  /** Prizes wait until late pouches have had time to be mined, so the pot and the board are final. */
  private settled(incoming: Incoming[], game: GameConfig, nowSec: number): boolean {
    const quietAt = bellAt(game, game.turns) + this.o.revealDelaySec + (this.o.settleSec ?? DEFAULT_SETTLE_SEC);
    return nowSec >= quietAt && !incoming.some((i) => !i.confirmed && parseMove(i.memo) !== null);
  }

  private async openAll(prev: Saved['opened'], need: Replay['needOpen'], game: GameConfig): Promise<Saved['opened']> {
    const next = { ...prev };
    for (const n of need) {
      if (!sealedFor(n.sealed, roundAtSec(bellAt(game, n.turn)), this.o.roundOf)) {
        next[n.txid] = null;
        continue;
      }
      try {
        next[n.txid] = await this.o.open(n.sealed);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (RETRYABLE.test(msg)) {
          log.error(`pouch ${n.txid.slice(0, 8)} not opened yet`, err);
        } else {
          log.error(`pouch ${n.txid.slice(0, 8)} is unreadable and will not count`, err);
          next[n.txid] = null;
        }
      }
    }
    return next;
  }

  private async pay(s: Saved, r: Replay, game: GameConfig): Promise<Saved> {
    const prizes = r.prizes.filter((p) => p.zats > 0);
    const base: Payout = { status: 'sending', txids: [], prizes, atSec: this.o.now() };
    if (prizes.length === 0) return { ...s, payout: { ...base, status: 'sent' } };
    await saveState(this.o.stateFile, { ...s, payout: base });
    const memo = (i: number): string => `${prizeMemoPrefix(game.id)} ${PLACES[i]} place. The steppe remembers.`;
    try {
      const txids = await this.o.wallet.send(prizes.map((p, i) => ({ address: p.player, amountZats: p.zats, memo: memo(i) })));
      log.info('prizes sent', { txids, prizes: prizes.map((p) => p.zats) });
      return { ...s, payout: { ...base, status: 'sent', txids } };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      log.error('prize payment failed', err);
      if (!NOT_BROADCAST.test(msg)) return { ...s, payout: base };
      return { ...s, payout: await this.payOneByOne(prizes, memo, base) };
    }
  }

  /** One unpayable winner address must not hold back the other prizes. */
  private async payOneByOne(prizes: Payout['prizes'], memo: (i: number) => string, base: Payout): Promise<Payout> {
    const txids: string[] = [];
    const unpaid: Payout['prizes'] = [];
    const uncertain: Payout['prizes'] = [];
    for (const [i, p] of prizes.entries()) {
      try {
        txids.push(...(await this.o.wallet.send([{ address: p.player, amountZats: p.zats, memo: memo(i) }])));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        log.error(`prize ${i + 1} was not confirmed as sent`, err);
        (NOT_BROADCAST.test(msg) ? unpaid : uncertain).push(p);
      }
    }
    return { ...base, status: 'sent', txids, unpaid, uncertain };
  }
}
