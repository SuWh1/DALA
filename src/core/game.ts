import { emptyBoard, prizeSplit, resolveTurn, standings, type BoardState, type Fight, type Move, type PlayerId, type Standing } from './rules.js';
import { parseMove, type GameConfig } from './memo.js';
import { bellAt } from './schedule.js';
import type { OpenedMove } from './seal.js';

const QUICKNET_GENESIS_SEC = 1692803367;
const QUICKNET_PERIOD_SEC = 3;

export const roundAtSec = (timeSec: number): number => Math.floor((timeSec - QUICKNET_GENESIS_SEC) / QUICKNET_PERIOD_SEC) + 1;

export interface Incoming {
  txid: string;
  timeSec: number | null;
  confirmed: boolean;
  valueZats: number;
  memo: string;
}

export interface TurnMove {
  txid: string;
  tag: string;
  bidZats: number;
  tile: number | null;
  player: PlayerId | null;
  banner: string | null;
  counted: boolean;
}

export interface TurnResult {
  turn: number;
  moves: TurnMove[];
  fights: Fight[];
}

export interface ReplayInput {
  game: GameConfig;
  announcedAtSec: number;
  incoming: Incoming[];
  opened: ReadonlyMap<string, OpenedMove | null>;
  nowSec: number;
  revealDelaySec: number;
  feeZats: number;
}

export interface Replay {
  board: BoardState;
  turnsResolved: number;
  history: TurnResult[];
  players: Record<PlayerId, { banner: string; color: number }>;
  potZats: number;
  standings: Standing[];
  prizes: { player: PlayerId; zats: number }[];
  over: boolean;
  needOpen: { txid: string; turn: number; sealed: Uint8Array }[];
  sealedByTurn: Record<number, string[]>;
}

interface Parsed extends Incoming {
  turn: number;
  tag: string;
  sealed: Uint8Array;
}

function unique(incoming: Incoming[]): Incoming[] {
  const byKey = new Map<string, Incoming>();
  for (const t of incoming) {
    const key = `${t.txid}|${t.memo}`;
    const prev = byKey.get(key);
    if (!prev || (!prev.confirmed && t.confirmed)) byKey.set(key, t);
  }
  return [...byKey.values()];
}

function parseAll(input: ReplayInput): Parsed[] {
  return unique(input.incoming).flatMap((t) => {
    const m = parseMove(t.memo);
    if (!m || m.turn > input.game.turns) return [];
    if (t.timeSec !== null && t.timeSec < input.announcedAtSec) return [];
    return [{ ...t, ...m }];
  });
}

function countable(p: Parsed, opened: OpenedMove | null | undefined, g: GameConfig): opened is OpenedMove {
  const bell = bellAt(g, p.turn);
  return (
    !!opened &&
    p.confirmed &&
    p.timeSec !== null &&
    p.timeSec < bell &&
    p.valueZats >= g.minBidZats &&
    opened.drandRound === roundAtSec(bell)
  );
}

function toTurnMove(p: Parsed, opened: OpenedMove | null | undefined, g: GameConfig): TurnMove {
  return {
    txid: p.txid,
    tag: p.tag,
    bidZats: p.valueZats,
    tile: opened?.tile ?? null,
    player: opened?.payoutAddress ?? null,
    banner: opened?.banner ?? null,
    counted: countable(p, opened, g),
  };
}

/** Rebuilds the whole game from what reached the vault; the referee and any verifier run this same function. */
export function replay(input: ReplayInput): Replay {
  const { game, opened, nowSec, revealDelaySec } = input;
  const parsed = parseAll(input);
  const players: Record<PlayerId, { banner: string; color: number }> = {};
  const history: TurnResult[] = [];
  const needOpen: Replay['needOpen'] = [];
  let board = emptyBoard();

  for (let turn = 1; turn <= game.turns; turn += 1) {
    if (bellAt(game, turn) + revealDelaySec > nowSec) break;
    const mine = parsed.filter((p) => p.turn === turn);
    const missing = mine.filter((p) => !opened.has(p.txid));
    if (missing.length > 0) {
      needOpen.push(...missing.map((p) => ({ txid: p.txid, turn, sealed: p.sealed })));
      break;
    }
    const moves = mine.map((p) => toTurnMove(p, opened.get(p.txid), game));
    const counted: Move[] = moves.flatMap((m) =>
      m.counted && m.player !== null && m.tile !== null ? [{ txid: m.txid, tile: m.tile, bidZats: m.bidZats, player: m.player, banner: m.banner ?? 'Rider' }] : [],
    );
    for (const m of counted) players[m.player] = { banner: m.banner, color: players[m.player]?.color ?? Object.keys(players).length };
    const result = resolveTurn(board, counted);
    board = result.board;
    history.push({ turn, moves, fights: result.fights });
  }

  const potZats = parsed.filter((p) => p.confirmed).reduce((sum, p) => sum + p.valueZats, 0);
  const banners = Object.fromEntries(Object.entries(players).map(([id, p]) => [id, p.banner]));
  const ranked = standings(board, banners);
  const sealedByTurn: Record<number, string[]> = {};
  for (const p of parsed) sealedByTurn[p.turn] = [...(sealedByTurn[p.turn] ?? []), p.tag];

  return {
    board,
    turnsResolved: history.length,
    history,
    players,
    potZats,
    standings: ranked,
    prizes: prizeSplit(potZats, ranked.map((s) => s.player), input.feeZats),
    over: history.length === game.turns,
    needOpen,
    sealedByTurn,
  };
}
