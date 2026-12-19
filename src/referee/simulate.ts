import { encodeGame, encodeMove, newTag } from '../core/memo.js';
import type { PublicState } from '../core/public.js';
import { BOARD, neighbors } from '../core/board.js';
import { sealMove } from '../core/seal.js';
import { encodeUnified } from '../core/unified.js';
import { FakeWallet } from './wallet/fake.js';

const RIDERS = ['Kulan', 'Burkit', 'Saiga', 'Tulpar', 'Bars'];
const MIN_BID = 100_000;

const randomAddress = (): string => encodeUnified('utest', [{ typecode: 3, data: crypto.getRandomValues(new Uint8Array(43)) }]);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)] as T;

/** A local game on a fake wallet with real time-lock seals, so the web game can be played and filmed without a chain. */
export async function startSimulation(): Promise<{ wallet: FakeWallet; step: (s: PublicState | null) => Promise<void>; pay: (memo: string, zats: number) => void }> {
  const wallet = new FakeWallet();
  const startAtSec = Math.floor(Date.now() / 1000) + 20;
  await wallet.send([{ address: await wallet.address(), amountZats: 10_000, memo: encodeGame({ id: 'sim', startAtSec, turnSeconds: 60, turns: 8, minBidZats: MIN_BID }) }]);
  const riders = RIDERS.map((name) => ({ name: `Bot ${name}`, address: randomAddress(), moved: new Set<number>() }));

  const step = async (s: PublicState | null): Promise<void> => {
    if (!s?.seal) return;
    const seal = s.seal;
    for (const rider of riders) {
      if (rider.moved.has(seal.turn) || Math.random() < 0.6) continue;
      rider.moved.add(seal.turn);
      const mine = s.board.map((t, i) => ({ t, i })).filter(({ t }) => t.owner !== null && s.players.find((p) => p.id === t.owner)?.banner === rider.name);
      const frontier = mine.flatMap(({ i }) => neighbors(i)).filter((i) => !mine.some((m) => m.i === i));
      const tile = frontier.length > 0 && Math.random() < 0.7 ? pick(frontier) : pick(BOARD).index;
      const sealed = await sealMove({ tile, banner: rider.name, payoutAddress: rider.address }, seal.round);
      const zats = MIN_BID * (1 + Math.floor(Math.random() * 4));
      wallet.receive({ memos: [encodeMove({ turn: seal.turn, tag: newTag(), sealed })], valueZats: zats, timeSec: Math.floor(Date.now() / 1000) });
    }
  };

  const pay = (memo: string, zats: number): void => {
    wallet.receive({ memos: [memo], valueZats: zats, timeSec: Math.floor(Date.now() / 1000) });
  };

  return { wallet, step, pay };
}
