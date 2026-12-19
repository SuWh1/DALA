import { encodeUnified } from '../../core/unified.js';
import type { Recipient, Transfer, Wallet } from './types.js';

const SIM_VAULT = encodeUnified('utest', [{ typecode: 3, data: new Uint8Array(43).fill(0x11) }]);

/** In-memory wallet for tests and the SIMULATE=true UI preview. It never touches a network. */
export class FakeWallet implements Wallet {
  private items: Transfer[] = [];
  private tip = 4_800_000;
  private counter = 0;

  constructor(private readonly addr = SIM_VAULT) {}

  receive(t: Partial<Transfer> & { memos: string[]; valueZats: number }): Transfer {
    const transfer: Transfer = {
      txid: t.txid ?? this.nextTxid(),
      kind: 'received',
      status: t.status ?? 'confirmed',
      blockHeight: t.blockHeight === undefined ? ++this.tip : t.blockHeight,
      timeSec: t.timeSec ?? Math.floor(Date.now() / 1000),
      recipientAddress: null,
      ...t,
    };
    this.items = [...this.items, transfer];
    return transfer;
  }

  get sent(): Transfer[] {
    return this.items.filter((t) => t.kind === 'sent' || t.kind === 'memo-to-self');
  }

  private nextTxid(): string {
    this.counter += 1;
    return this.counter.toString(16).padStart(64, '0');
  }

  async address(): Promise<string> {
    return this.addr;
  }

  async transfers(memoFilter?: string): Promise<Transfer[]> {
    return this.items.filter((t) => !memoFilter || t.memos.some((m) => m.includes(memoFilter)));
  }

  async send(recipients: Recipient[]): Promise<string[]> {
    const txid = this.nextTxid();
    const now = Math.floor(Date.now() / 1000);
    const rows = recipients.map((r): Transfer => ({
      txid,
      kind: r.address === this.addr ? 'memo-to-self' : 'sent',
      status: 'confirmed',
      blockHeight: ++this.tip,
      timeSec: now,
      valueZats: r.amountZats,
      memos: r.memo ? [r.memo] : [],
      recipientAddress: r.address === this.addr ? null : r.address,
    }));
    this.items = [...this.items, ...rows];
    return [txid];
  }

  async height(): Promise<number> {
    return this.tip;
  }

  async viewingKey(): Promise<{ ufvk: string; birthday: number }> {
    return { ufvk: 'uviewtest1simulated', birthday: 4_799_000 };
  }
}
