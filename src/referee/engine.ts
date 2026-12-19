import { replay, type Incoming, type Replay } from '../core/game.js';
import { parseGame, type GameConfig } from '../core/memo.js';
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
}

interface Payout {
  status: 'sending' | 'sent';
  txids: string[];
  prizes: { player: string; zats: number }[];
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

const RETRYABLE = /fetch|network|ECONN|ENOTFOUND|EAI_AGAIN|timed? ?out|too early|socket|\b5\d\d\b/i;
const UNKNOWN_SEND = /timed out|exited/i;
const PLACES = ['1st', '2nd', '3rd'];

const fresh = (gameKey: string | null): Saved => ({ gameKey, opened: {}, payout: null, viewingKey: null });

export function findGame(transfers: Transfer[], nowSec: number): Announced | null {
  const found = transfers
    .filter((t) => t.kind === 'memo-to-self')
    .flatMap((t) => t.memos.map((m) => parseGame(m)).filter((g): g is GameConfig => g !== null).map((game) => ({ game, atSec: t.timeSec ?? nowSec })));
  return found.sort((a, b) => b.atSec - a.atSec)[0] ?? null;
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
    const key = announced ? `${announced.game.id}:${announced.game.startAtSec}` : null;
    let s = this.saved.gameKey === key ? this.saved : fresh(key);
    let r: Replay | null = null;

    if (announced) {
      const incoming = transfers.filter((t) => t.kind === 'received').map(toIncoming);
      const run = (opened: Saved['opened']): Replay =>
        replay({ game: announced.game, announcedAtSec: announced.atSec, incoming, opened: new Map(Object.entries(opened)), nowSec, revealDelaySec: this.o.revealDelaySec, feeZats: this.o.feeZats });
      r = run(s.opened);
      while (r.needOpen.length > 0) {
        const opened = await this.openAll(s.opened, r.needOpen);
        if (Object.keys(opened).length === Object.keys(s.opened).length) break;
        s = { ...s, opened };
        r = run(s.opened);
      }
      if (r.over && !s.payout) s = await this.pay(s, r, announced.game);
      if (s.payout?.status === 'sent' && !s.viewingKey) s = { ...s, viewingKey: await this.o.wallet.viewingKey() };
    }

    if (s !== this.saved) await saveState(this.o.stateFile, s);
    this.saved = s;
    this.last = toPublic({
      network: this.o.network,
      vaultAddress: this.vault,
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

  private async openAll(prev: Saved['opened'], need: Replay['needOpen']): Promise<Saved['opened']> {
    const next = { ...prev };
    for (const n of need) {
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
    try {
      const txids = await this.o.wallet.send(prizes.map((p, i) => ({ address: p.player, amountZats: p.zats, memo: `DALA ${game.id}: ${PLACES[i]} place. The steppe remembers.` })));
      log.info('prizes sent', { txids, prizes: prizes.map((p) => p.zats) });
      return { ...s, payout: { ...base, status: 'sent', txids } };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      log.error('prize payment failed', err);
      return UNKNOWN_SEND.test(msg) ? { ...s, payout: base } : s;
    }
  }
}
