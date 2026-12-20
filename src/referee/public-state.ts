import type { Replay } from '../core/game.js';
import type { GameConfig } from '../core/memo.js';
import type { PublicFight, PublicPlayer, PublicPrize, PublicState, PublicTile } from '../core/public.js';
import type { Fight, PlayerId, TileState } from '../core/rules.js';
import { bellAt, phaseAt, turnAt, type Phase } from '../core/schedule.js';
import { roundAtSec } from '../core/game.js';

export interface PublicInput {
  network: 'test' | 'main';
  vaultAddress: string;
  nowSec: number;
  lastCallSec: number;
  faucet: boolean;
  simulated: boolean;
  game: GameConfig | null;
  announcedAtSec: number | null;
  replay: Replay | null;
  payout: { txids: string[]; prizes: { player: PlayerId; zats: number }[] } | null;
  viewingKey: { ufvk: string; birthday: number } | null;
}

function sealTurn(g: GameConfig, phase: Phase, turn: number | null): number | null {
  if (phase === 'waiting') return 1;
  if (phase === 'open') return turn;
  if (phase === 'last-call' && turn !== null && turn < g.turns) return turn + 1;
  return null;
}

/** Payout addresses never leave the referee: players are shown as p0, p1, ... in order of first capture. */
export function toPublic(a: PublicInput): PublicState {
  const r = a.replay;
  const g = a.game;
  const idOf = (p: PlayerId | null): string | null => (p === null ? null : `p${r?.players[p]?.color ?? '?'}`);
  const tile = (t: TileState): PublicTile => ({ owner: idOf(t.owner), strength: t.strength });
  const fight = (f: Fight): PublicFight => ({
    tile: f.tile,
    bids: f.bids.map((b) => ({ player: idOf(b.player) ?? '', banner: b.banner, total: b.total })),
    before: tile(f.before),
    after: tile(f.after),
    winner: idOf(f.winner),
  });
  const prize = (p: { player: PlayerId; zats: number }): PublicPrize => ({ player: idOf(p.player) ?? '', zats: p.zats });

  const phase: Phase = !g ? 'waiting' : r?.over ? 'over' : phaseAt(g, a.nowSec, a.lastCallSec);
  const turn = !g ? null : (turnAt(g, a.nowSec) ?? (a.nowSec < g.startAtSec ? 1 : null));
  const sealFor = g ? sealTurn(g, phase, turn) : null;
  const ranked = new Map((r?.standings ?? []).map((s) => [s.player, s]));
  const place = new Map((r?.standings ?? []).map((s, i) => [s.player, i]));
  const players: PublicPlayer[] = Object.entries(r?.players ?? {})
    .sort(([x, px], [y, py]) => (place.get(x) ?? Infinity) - (place.get(y) ?? Infinity) || px.color - py.color)
    .map(([id, p]) => ({ id: idOf(id) ?? '', banner: p.banner, color: p.color, points: ranked.get(id)?.points ?? 0, tiles: ranked.get(id)?.tiles ?? 0 }));

  return {
    network: a.network,
    vaultAddress: a.vaultAddress,
    nowSec: a.nowSec,
    game: g,
    announcedAtSec: a.announcedAtSec,
    phase,
    turn,
    bellAtSec: g && turn !== null ? bellAt(g, turn) : null,
    seal: g && sealFor !== null ? { turn: sealFor, round: roundAtSec(bellAt(g, sealFor)), bellAtSec: bellAt(g, sealFor) } : null,
    sealed: r?.sealedByTurn ?? {},
    turnsResolved: r?.turnsResolved ?? 0,
    board: (r?.board ?? []).map(tile),
    players,
    potZats: r?.potZats ?? 0,
    prizes: (r?.prizes ?? []).map(prize),
    history: (r?.history ?? []).map((h) => ({
      turn: h.turn,
      moves: h.moves.map((m) => ({ tag: m.tag, bidZats: m.bidZats, tile: m.tile, player: idOf(m.player), counted: m.counted })),
      fights: h.fights.map(fight),
    })),
    payout: a.payout ? { txids: a.payout.txids, prizes: a.payout.prizes.map(prize) } : null,
    viewingKey: a.viewingKey,
    faucet: a.faucet,
    simulated: a.simulated,
  };
}
