import { payoutReceiver } from '../core/unified.js';
import { log } from './log.js';
import type { Wallet } from './wallet/types.js';

export interface FaucetOptions {
  wallet: Wallet;
  amountZats: number;
  dailyCap: number;
  ipCooldownSec: number;
  now: () => number;
}

export type FaucetReply = { ok: true } | { ok: false; error: string };

const DAY = 86_400;
const MAX_BATCH = 20;

/** Hands out a few test coins; claims wait in a queue and go out together, so one vault note covers many people. */
export class Faucet {
  // shortcut: claim limits live in memory and reset on restart, persist them if the referee restarts often
  private queue: string[] = [];
  private claimed = new Set<string>();
  private lastByIp = new Map<string, number>();
  private day = -1;
  private today = 0;

  constructor(private readonly o: FaucetOptions) {}

  get queued(): number {
    return this.queue.length;
  }

  request(rawAddress: string, ip: string): FaucetReply {
    const address = rawAddress.trim().toLowerCase();
    const now = this.o.now();
    const day = Math.floor(now / DAY);
    if (day !== this.day) {
      this.day = day;
      this.today = 0;
    }
    try {
      payoutReceiver(address, 'test');
    } catch {
      return { ok: false, error: 'That does not look like a Zcash testnet address.' };
    }
    if (this.claimed.has(address)) return { ok: false, error: 'This address already got its coins.' };
    const last = this.lastByIp.get(ip);
    if (last !== undefined && now - last < this.o.ipCooldownSec) return { ok: false, error: 'Coins were just sent from here. Try again later.' };
    if (this.today >= this.o.dailyCap) return { ok: false, error: 'The well is dry for today.' };
    this.claimed = new Set([...this.claimed, address]);
    this.lastByIp = new Map([...this.lastByIp, [ip, now]]);
    this.today += 1;
    this.queue = [...this.queue, address];
    return { ok: true };
  }

  async flush(): Promise<void> {
    const batch = this.queue.slice(0, MAX_BATCH);
    if (batch.length === 0) return;
    try {
      const txids = await this.o.wallet.send(batch.map((address) => ({ address, amountZats: this.o.amountZats, memo: 'Coins for DALA. Good luck on the steppe.' })));
      this.queue = this.queue.slice(batch.length);
      log.info('faucet sent', { count: batch.length, txids });
    } catch (err: unknown) {
      log.error('faucet payment failed, will retry', err);
    }
  }
}
