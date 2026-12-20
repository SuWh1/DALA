import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { parseFirstAddress, parseTransfers } from './zingo-parse.js';
import type { Recipient, Transfer, Wallet } from './types.js';
import { log } from '../log.js';

export interface ZingoOptions {
  bin: string;
  dataDir: string;
  server: string;
  logFile: string;
  chain?: 'testnet' | 'mainnet';
  viewKey?: { ufvk: string; birthday: number };
  maxChildAgeMs?: number;
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

/** Finds the end of the first JSON value in text, honoring strings, or -1 when it is not complete yet. */
export function jsonEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i += 1;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') depth += 1;
    else if (c === '}' || c === ']') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

export const restoreArgs = (viewKey: ZingoOptions['viewKey'], walletExists: boolean): string[] =>
  viewKey && !walletExists ? ['--viewkey', viewKey.ufvk, '--birthday', String(viewKey.birthday)] : [];

/** One long-lived interactive zingolib-cli: it keeps syncing in the background while commands run one at a time. */
export class ZingoSession implements Wallet {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private pending: Pending | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private startedAt = 0;

  constructor(private readonly opts: ZingoOptions) {}

  private ensure(): ChildProcessWithoutNullStreams {
    if (this.child && this.child.exitCode === null) return this.child;
    const { bin, dataDir, server, logFile, chain = 'testnet', viewKey } = this.opts;
    const restore = restoreArgs(viewKey, existsSync(path.join(dataDir, 'zingo-wallet.dat')));
    const child = spawn(bin, ['--chain', chain, '--server', server, '--data-dir', dataDir, '--log-file', logFile, ...restore]);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (this.child !== child) return;
      this.buffer += chunk;
      this.drain();
    });
    child.stderr.on('data', () => undefined);
    child.stdin.on('error', (err) => log.error('zingolib-cli input closed', err));
    child.on('exit', (code) => {
      log.info('zingolib-cli exited', { code });
      if (this.child !== child) return;
      if (this.pending) clearTimeout(this.pending.timer);
      this.pending?.reject(new Error(`zingolib-cli exited with code ${code}`));
      this.pending = null;
      this.child = null;
    });
    this.child = child;
    this.startedAt = Date.now();
    this.buffer = '';
    return child;
  }

  private drain(): void {
    if (!this.pending) return;
    const errorLine = this.buffer.match(/^(Error|error)[:\s].*$/m);
    const start = this.buffer.search(/[[{]/);
    if (errorLine && (start < 0 || (errorLine.index ?? 0) < start)) {
      const p = this.pending;
      this.pending = null;
      clearTimeout(p.timer);
      this.buffer = this.buffer.slice((errorLine.index ?? 0) + errorLine[0].length);
      p.reject(new Error(errorLine[0]));
      return;
    }
    if (start < 0) return;
    const end = jsonEnd(this.buffer, start);
    if (end < 0) return;
    const p = this.pending;
    this.pending = null;
    clearTimeout(p.timer);
    const raw = this.buffer.slice(start, end);
    this.buffer = this.buffer.slice(end);
    try {
      p.resolve(JSON.parse(raw));
    } catch (err: unknown) {
      p.reject(new Error(`unparseable zingo output: ${(err as Error).message}`));
    }
  }

  run(command: string, timeoutMs = 120_000): Promise<unknown> {
    const task = () =>
      new Promise<unknown>((resolve, reject) => {
        const child = this.ensure();
        this.buffer = '';
        const timer = setTimeout(() => {
          this.pending = null;
          this.child = null;
          child.kill();
          reject(new Error(`zingolib-cli timed out on "${command.split(' ')[0]}": ${this.buffer.slice(0, 300)}`));
        }, timeoutMs);
        this.pending = { resolve, reject, timer };
        child.stdin.write(command + '\n');
      });
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async address(): Promise<string> {
    return parseFirstAddress(await this.run('addresses'));
  }

  async transfers(memoFilter?: string): Promise<Transfer[]> {
    if (this.tooOld()) await this.restartAndSync();
    return parseTransfers(await this.run(memoFilter ? `messages ${memoFilter}` : 'messages'));
  }

  async send(recipients: Recipient[]): Promise<string[]> {
    const json = JSON.stringify(recipients.map((r) => ({ address: r.address, amount: r.amountZats, ...(r.memo ? { memo: r.memo } : {}) })));
    if (json.includes("'")) throw new Error('memo must not contain single quotes');
    const out = (await this.run(`quicksend '${json}'`, 300_000)) as { txids?: unknown };
    if (!Array.isArray(out.txids) || out.txids.length === 0) throw new Error('quicksend returned no txids');
    return out.txids.map(String);
  }

  async syncPercent(): Promise<number> {
    const out = (await this.run('sync status')) as { percentage_total_blocks_scanned?: unknown };
    return typeof out.percentage_total_blocks_scanned === 'number' ? out.percentage_total_blocks_scanned : 0;
  }

  async viewingKey(): Promise<{ ufvk: string; birthday: number }> {
    const out = (await this.run('export_ufvk')) as { ufvk?: unknown; birthday?: unknown };
    if (typeof out.ufvk !== 'string') throw new Error('export_ufvk returned no key');
    return { ufvk: out.ufvk, birthday: Number(out.birthday ?? 0) };
  }

  private tooOld(): boolean {
    const max = this.opts.maxChildAgeMs;
    return max !== undefined && this.child !== null && this.pending === null && Date.now() - this.startedAt > max;
  }

  // zingolib-cli can stop syncing after a network outage while still answering, so long-lived readers restart it
  private async restartAndSync(): Promise<void> {
    const old = this.child;
    this.child = null;
    old?.stdin.write('quit\n');
    setTimeout(() => old?.kill(), 1500);
    const until = Date.now() + 90_000;
    while (Date.now() < until) {
      if ((await this.syncPercent().catch(() => 0)) >= 100) return;
      await new Promise((r) => setTimeout(r, 2000));
    }
    log.info('zingolib-cli still syncing after a restart', { waitedMs: 90_000 });
  }

  async close(): Promise<void> {
    if (!this.child) return;
    this.child.stdin.write('quit\n');
    await new Promise((r) => setTimeout(r, 1500));
    this.child?.kill();
  }
}
