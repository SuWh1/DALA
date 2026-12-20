import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeMove, newTag } from '../src/core/memo.js';
import type { PublicState } from '../src/core/public.js';
import { createPractice, randomAddress, type Practice } from '../web/src/practice.js';

interface Clock {
  now: () => number;
  advance: (sec: number) => void;
}

function fakeClock(): Clock {
  let ms = Date.UTC(2026, 11, 20, 12, 0, 0);
  return { now: () => ms, advance: (sec) => void (ms += sec * 1000) };
}

async function until(p: Practice, clock: Clock, done: (s: PublicState) => boolean, maxSec: number): Promise<{ s: PublicState; sec: number } | null> {
  for (let sec = 0; sec <= maxSec; sec += 1) {
    const s = await p.tick();
    if (done(s)) return { s, sec };
    clock.advance(1);
  }
  return null;
}

function plant(p: Practice, s: PublicState, tile: number): void {
  assert.ok(s.seal, 'a bell should be open for moves');
  const sealed = p.seal({ tile, banner: 'You', payoutAddress: randomAddress() }, s.seal.round);
  p.pay(encodeMove({ turn: s.seal.turn, tag: newTag(), sealed }), 300_000);
}

async function openPractice(): Promise<{ p: Practice; clock: Clock; s: PublicState }> {
  const clock = fakeClock();
  const p = createPractice({ turnSeconds: 60, nowMs: clock.now, random: () => 0.5 });
  const open = await until(p, clock, (s) => s.phase === 'open', 10);
  assert.ok(open, 'the practice game should open within its start delay');
  return { p, clock, s: open.s };
}

describe('practice round', () => {
  it('should ring the bell early once you and every bot have moved', async () => {
    const { p, clock, s } = await openPractice();
    plant(p, s, 18);
    const rung = await until(p, clock, (x) => x.turnsResolved === 1, 30);
    assert.ok(rung, 'the bell should ring long before its 60 second timer');
    assert.ok(rung.sec < 15, `rang after ${rung.sec}s`);
  });

  it('should say everyone is in before it rings early', async () => {
    const { p, clock, s } = await openPractice();
    plant(p, s, 18);
    const allIn = await until(p, clock, () => p.allIn(), 10);
    assert.ok(allIn, 'everyone should be in after the bots answer');
    assert.equal(allIn.s.turnsResolved, 0);
  });

  it('should keep the full bell when you have not moved', async () => {
    const { p, clock } = await openPractice();
    const early = await until(p, clock, (x) => x.turnsResolved > 0 || p.allIn(), 40);
    assert.equal(early, null);
  });

  it('should count your move when the bell rings', async () => {
    const { p, clock, s } = await openPractice();
    plant(p, s, 18);
    const rung = await until(p, clock, (x) => x.turnsResolved === 1, 30);
    const mine = rung?.s.history[0]?.moves.filter((m) => m.tile === 18 && m.bidZats === 300_000) ?? [];
    assert.equal(mine.length, 1);
    assert.equal(mine[0]?.counted, true);
  });

  it('should wait for the last bell to resolve before ringing the next one early', async () => {
    const { p, clock } = await openPractice();
    const lastCall = await until(p, clock, (x) => x.phase === 'last-call', 70);
    assert.ok(lastCall, 'turn 1 should reach last call');
    plant(p, lastCall.s, 18);
    const one = await until(p, clock, (x) => x.turnsResolved === 1, 30);
    assert.ok(one, 'bell 1 should resolve');
    const two = await until(p, clock, (x) => x.turnsResolved === 2, 30);
    assert.ok(two && two.sec >= 5, `bell 2 resolved ${two?.sec}s after bell 1, inside its reveal`);
  });

  it('should open the next bell with a full timer after an early bell', async () => {
    const { p, clock, s } = await openPractice();
    plant(p, s, 18);
    const rung = await until(p, clock, (x) => x.turnsResolved === 1, 30);
    assert.ok(rung?.s.bellAtSec && rung.s.bellAtSec - rung.s.nowSec > 50, 'bell 2 should get most of its 60 seconds');
  });
});

describe('practice settings', () => {
  it('should ride with as many bots as asked', async () => {
    const clock = fakeClock();
    const p = createPractice({ turnSeconds: 60, nowMs: clock.now, random: () => 0.5, bots: 7 });
    const open = await until(p, clock, (s) => s.phase === 'open', 10);
    assert.ok(open);
    plant(p, open.s, 18);
    const rung = await until(p, clock, (x) => x.turnsResolved === 1, 30);
    assert.ok(rung);
    const movers = new Set(rung.s.history[0]?.moves.map((m) => m.player));
    assert.equal(movers.size, 8);
  });

  it('should take each bid of yours out of your purse', async () => {
    const { p, s } = await openPractice();
    const before = p.purse();
    plant(p, s, 18);
    assert.equal(p.purse(), before - 300_000);
  });

  it('should keep every bot inside its purse for the whole game', async () => {
    const clock = fakeClock();
    const p = createPractice({ turnSeconds: 30, nowMs: clock.now, random: Math.random, bots: 6, level: 'hard' });
    const done = await until(p, clock, (x) => x.phase === 'over' && x.turnsResolved >= (x.game?.turns ?? 0), 400);
    assert.ok(done, 'the game should finish');
    const spent = new Map<string, number>();
    for (const h of done.s.history) for (const m of h.moves) if (m.player) spent.set(m.player, (spent.get(m.player) ?? 0) + m.bidZats);
    for (const [player, zats] of spent) assert.ok(zats <= p.budget, `${player} spent ${zats}`);
  });

  it('should hold the first bell until the rider rides', async () => {
    const clock = fakeClock();
    const p = createPractice({ turnSeconds: 20, nowMs: clock.now, random: () => 0.5 });
    clock.advance(60);
    p.begin();
    const s = await p.tick();
    assert.ok(s.game && s.game.startAtSec > s.nowSec, 'the game should not have started while the start screen was open');
  });
});
