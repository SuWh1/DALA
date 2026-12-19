import { BOARD } from './board.js';

export type PlayerId = string;

export interface Move {
  txid: string;
  tile: number;
  bidZats: number;
  player: PlayerId;
  banner: string;
}

export interface TileState {
  owner: PlayerId | null;
  strength: number;
}

export type BoardState = TileState[];

export interface Bid {
  player: PlayerId;
  banner: string;
  total: number;
}

export interface Fight {
  tile: number;
  bids: Bid[];
  before: TileState;
  after: TileState;
  winner: PlayerId | null;
}

export const emptyBoard = (): BoardState => BOARD.map(() => ({ owner: null, strength: 0 }));

function totalsByPlayer(moves: Move[]): Bid[] {
  const totals = new Map<PlayerId, Bid>();
  for (const m of moves) {
    const prev = totals.get(m.player);
    totals.set(m.player, { player: m.player, banner: m.banner, total: (prev?.total ?? 0) + m.bidZats });
  }
  return [...totals.values()].sort((a, b) => b.total - a.total || a.player.localeCompare(b.player));
}

function fightOver(before: TileState, bids: Bid[]): TileState {
  const defense = before.strength + (bids.find((b) => b.player === before.owner)?.total ?? 0);
  const challengers = bids.filter((b) => b.player !== before.owner);
  const top = challengers[0];
  const tiedAtTop = top !== undefined && challengers[1]?.total === top.total;
  if (top && !tiedAtTop && top.total > defense) return { owner: top.player, strength: top.total };
  return { owner: before.owner, strength: before.owner ? defense : 0 };
}

/** One bell: every tile's bids are compared at once; a tile changes hands only to a single bid above its strength. */
export function resolveTurn(board: BoardState, moves: Move[]): { board: BoardState; fights: Fight[] } {
  const byTile = new Map<number, Move[]>();
  for (const m of moves) {
    if (!Number.isInteger(m.tile) || !BOARD[m.tile] || m.bidZats <= 0) continue;
    byTile.set(m.tile, [...(byTile.get(m.tile) ?? []), m]);
  }
  const next = board.map((t) => ({ ...t }));
  const fights: Fight[] = [...byTile.keys()].sort((a, b) => a - b).map((tile) => {
    const before = board[tile] ?? { owner: null, strength: 0 };
    const bids = totalsByPlayer(byTile.get(tile) ?? []);
    const after = fightOver(before, bids);
    next[tile] = after;
    return { tile, bids, before, after, winner: after.owner !== before.owner ? after.owner : null };
  });
  return { board: next, fights };
}

export interface Standing {
  player: PlayerId;
  banner: string;
  points: number;
  tiles: number;
}

export function standings(board: BoardState, banners: Record<PlayerId, string>): Standing[] {
  const rows = new Map<PlayerId, Standing>();
  board.forEach((t, i) => {
    if (!t.owner) return;
    const prev = rows.get(t.owner) ?? { player: t.owner, banner: banners[t.owner] ?? 'Rider', points: 0, tiles: 0 };
    rows.set(t.owner, { ...prev, points: prev.points + (BOARD[i]?.points ?? 0), tiles: prev.tiles + 1 });
  });
  return [...rows.values()].sort((a, b) => b.points - a.points || b.tiles - a.tiles || a.banner.localeCompare(b.banner));
}

const SHARES = [60, 30, 10];

export function prizeSplit(potZats: number, ranked: PlayerId[], feeZats: number): { player: PlayerId; zats: number }[] {
  const net = potZats - feeZats;
  const winners = ranked.slice(0, SHARES.length);
  if (net <= 0 || winners.length === 0) return [];
  const weights = SHARES.slice(0, winners.length);
  const sum = weights.reduce((a, b) => a + b, 0);
  return winners.map((player, i) => ({ player, zats: Math.floor((net * (weights[i] ?? 0)) / sum) }));
}
