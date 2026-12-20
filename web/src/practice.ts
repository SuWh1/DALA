import { replay, type Incoming } from '../../src/core/game.js';
import { encodeMove, newTag, type GameConfig } from '../../src/core/memo.js';
import type { PublicState } from '../../src/core/public.js';
import { sealMove, unsealMove, type OpenedMove } from '../../src/core/seal.js';
import { encodeUnified } from '../../src/core/unified.js';
import { chooseBid, chooseTile } from '../../src/referee/bot-brain.js';
import { toPublic } from '../../src/referee/public-state.js';

const RIDERS = ['Kulan', 'Burkit', 'Saiga', 'Tulpar'];
const MIN_BID = 100_000;
const TURN_SECONDS = 40;
const REVEAL_DELAY = 3;

export const randomAddress = (): string => encodeUnified('utest', [{ typecode: 3, data: crypto.getRandomValues(new Uint8Array(43)) }]);

/** A whole game inside the browser: same rules, same seals, bots instead of people and no coins. */
export function createPractice(turnSeconds = TURN_SECONDS): { tick: () => Promise<PublicState>; pay: (memo: string, zats: number) => void } {
  const now = (): number => Math.floor(Date.now() / 1000);
  const lastCall = Math.min(8, Math.floor(turnSeconds / 4));
  const game: GameConfig = { id: 'practice', startAtSec: now() + 4, turnSeconds, turns: 6, minBidZats: MIN_BID };
  const riders = RIDERS.map((name) => ({ banner: `Bot ${name}`, address: randomAddress(), plan: new Map<number, number>() }));
  let incoming: Incoming[] = [];
  const opened = new Map<string, OpenedMove | null>();
  const opening = new Set<string>();
  let last: PublicState | null = null;
  let n = 0;

  const add = (memo: string, zats: number): void => {
    n += 1;
    incoming = [...incoming, { txid: `practice-${n}`, timeSec: now(), confirmed: true, valueZats: zats, memo }];
  };

  async function botsMove(s: PublicState): Promise<void> {
    const seal = s.seal;
    if (!seal) return;
    for (const r of riders) {
      if (!r.plan.has(seal.turn)) r.plan.set(seal.turn, Math.random() < 0.85 ? now() + 2 + Math.floor(Math.random() * 18) : -1);
      const at = r.plan.get(seal.turn) ?? -1;
      if (at < 0 || now() < at) continue;
      r.plan.set(seal.turn, -1);
      const tile = chooseTile(s, r.banner);
      const sealed = await sealMove({ tile, banner: r.banner, payoutAddress: r.address }, seal.round);
      add(encodeMove({ turn: seal.turn, tag: newTag(), sealed }), chooseBid(s, tile, MIN_BID));
    }
  }

  async function tick(): Promise<PublicState> {
    const r = replay({ game, announcedAtSec: game.startAtSec - 60, incoming, opened, nowSec: now(), revealDelaySec: REVEAL_DELAY, feeZats: 0 });
    for (const need of r.needOpen) {
      if (opening.has(need.txid)) continue;
      opening.add(need.txid);
      void unsealMove(need.sealed)
        .then((m) => opened.set(need.txid, m))
        .catch(() => opened.set(need.txid, null));
    }
    last = toPublic({ network: 'test', vaultAddress: 'practice', nowSec: now(), lastCallSec: lastCall, faucet: false, simulated: true, game, announcedAtSec: game.startAtSec - 60, replay: r, payout: null, viewingKey: null });
    void botsMove(last);
    return last;
  }

  return { tick, pay: add };
}
