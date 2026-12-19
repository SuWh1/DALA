import type { GameConfig } from './memo.js';
import type { Phase } from './schedule.js';

export interface PublicTile {
  owner: string | null;
  strength: number;
}

export interface PublicPlayer {
  id: string;
  banner: string;
  color: number;
  points: number;
  tiles: number;
}

export interface PublicFight {
  tile: number;
  bids: { player: string; banner: string; total: number }[];
  before: PublicTile;
  after: PublicTile;
  winner: string | null;
}

export interface PublicMove {
  tag: string;
  bidZats: number;
  tile: number | null;
  player: string | null;
  counted: boolean;
}

export interface PublicTurn {
  turn: number;
  moves: PublicMove[];
  fights: PublicFight[];
}

export interface PublicPrize {
  player: string;
  zats: number;
}

export interface PublicState {
  network: 'test' | 'main';
  vaultAddress: string;
  nowSec: number;
  game: GameConfig | null;
  announcedAtSec: number | null;
  phase: Phase;
  turn: number | null;
  bellAtSec: number | null;
  seal: { turn: number; round: number; bellAtSec: number } | null;
  sealed: Record<number, string[]>;
  turnsResolved: number;
  board: PublicTile[];
  players: PublicPlayer[];
  potZats: number;
  prizes: PublicPrize[];
  history: PublicTurn[];
  payout: { txids: string[]; prizes: PublicPrize[] } | null;
  viewingKey: { ufvk: string; birthday: number } | null;
  faucet: boolean;
  simulated: boolean;
}
