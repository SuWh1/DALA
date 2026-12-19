import type { Transfer } from './types.js';

/** zingolib-cli prints pretty JSON, sometimes after log lines; take the first JSON value. */
export function parseJsonOutput(stdout: string): unknown {
  const start = stdout.search(/[[{]/);
  if (start < 0) throw new Error(`no JSON in zingo-cli output: ${stdout.slice(0, 200)}`);
  return JSON.parse(stdout.slice(start));
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function parseTransfers(json: unknown): Transfer[] {
  const list = Array.isArray(json) ? json : (json as { value_transfers?: unknown })?.value_transfers;
  if (!Array.isArray(list)) throw new Error('zingo-cli transfers output has no value_transfers list');
  return list.map((raw: Record<string, unknown>) => ({
    txid: str(raw.txid) ?? '',
    kind: str(raw.kind) ?? 'unknown',
    status: str(raw.status) ?? 'unknown',
    blockHeight: num(raw.blockheight),
    timeSec: num(raw.datetime),
    valueZats: num(raw.value) ?? 0,
    memos: Array.isArray(raw.memos) ? raw.memos.filter((m): m is string => typeof m === 'string') : [],
    recipientAddress: str(raw.recipient_address),
  }));
}

export function parseFirstAddress(json: unknown): string {
  const list = Array.isArray(json) ? json : [];
  for (const item of list as Record<string, unknown>[]) {
    const addr = str(item.encoded_address) ?? str(item.address);
    if (addr) return addr;
  }
  throw new Error('zingo-cli returned no unified address');
}
