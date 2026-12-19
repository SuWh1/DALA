import type { PublicState } from '../../src/core/public.js';

type Listener = (next: PublicState, prev: PublicState | null) => void;

const listeners: Listener[] = [];
let current: PublicState | null = null;
let offsetSec = 0;
let failures = 0;
let onStatus: (ok: boolean) => void = () => undefined;

let bestRttMs = Infinity;
let bestAt = 0;

function push(next: PublicState, rttMs = 0, sentAtMs = Date.now()): void {
  const now = Date.now();
  if (rttMs <= bestRttMs * 1.5 || now - bestAt > 60_000) {
    bestRttMs = Math.min(rttMs, bestRttMs);
    bestAt = now;
    offsetSec = next.nowSec + 0.5 - (sentAtMs + rttMs / 2) / 1000;
  }
  const prev = current;
  current = next;
  for (const fn of listeners) fn(next, prev);
}

export const state = (): PublicState | null => current;
export const serverNow = (): number => Date.now() / 1000 + offsetSec;
export const onState = (fn: Listener): void => {
  listeners.push(fn);
};
export const onConnection = (fn: (ok: boolean) => void): void => {
  onStatus = fn;
};

function nextDelayMs(s: PublicState | null): number {
  if (!s || failures > 0) return Math.min(15_000, 2000 * 2 ** failures);
  const bellPassed = s.bellAtSec !== null && serverNow() > s.bellAtSec - 2;
  const waitingReveal = s.game !== null && s.phase !== 'waiting' && s.turnsResolved < (s.turn ?? s.game.turns + 1) - 1;
  return bellPassed || waitingReveal ? 1500 : 4000;
}

async function poll(): Promise<void> {
  try {
    const sentAt = Date.now();
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    const next = (await res.json()) as PublicState;
    failures = 0;
    onStatus(true);
    push(next, Date.now() - sentAt, sentAt);
  } catch {
    failures = Math.min(failures + 1, 4);
    onStatus(false);
  }
  setTimeout(() => void poll(), nextDelayMs(current));
}

export const startPolling = (): void => void poll();

export function startFeed(tick: () => Promise<PublicState>): void {
  const loop = async (): Promise<void> => {
    push(await tick());
    setTimeout(() => void loop(), 1000);
  };
  void loop();
}
