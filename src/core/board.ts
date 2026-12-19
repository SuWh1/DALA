export type TileKind = 'steppe' | 'hills' | 'mountain' | 'lake' | 'sand' | 'aul' | 'peak';

export interface Tile {
  index: number;
  q: number;
  r: number;
  kind: TileKind;
  points: number;
  name: string;
}

const RADIUS = 3;
const AULS: Record<string, string> = { '2,0': 'Kokshe', '0,2': 'Saryarka', '-2,2': 'Akbulak', '-2,0': 'Turan', '0,-2': 'Ertis', '2,-2': 'Zhetisu' };
const TERRAIN: Record<string, TileKind> = {
  '1,0': 'mountain', '0,1': 'hills', '-1,1': 'mountain', '-1,0': 'hills', '0,-1': 'mountain', '1,-1': 'hills',
  '3,-1': 'lake', '3,-2': 'lake', '2,-1': 'lake',
  '-3,1': 'sand', '-3,2': 'sand', '-2,3': 'sand', '-1,3': 'sand',
  '1,2': 'hills', '-3,0': 'hills', '1,-3': 'hills', '3,-3': 'mountain', '-1,-2': 'hills',
};

function kindAt(q: number, r: number): { kind: TileKind; name: string; points: number } {
  const key = `${q},${r}`;
  if (q === 0 && r === 0) return { kind: 'peak', name: 'Altyn Tau', points: 3 };
  if (AULS[key]) return { kind: 'aul', name: AULS[key], points: 2 };
  return { kind: TERRAIN[key] ?? 'steppe', name: '', points: 1 };
}

function build(): Tile[] {
  const tiles: Tile[] = [];
  for (let r = -RADIUS; r <= RADIUS; r += 1) {
    for (let q = Math.max(-RADIUS, -r - RADIUS); q <= Math.min(RADIUS, -r + RADIUS); q += 1) {
      tiles.push({ index: tiles.length, q, r, ...kindAt(q, r) });
    }
  }
  return tiles;
}

export const BOARD: readonly Tile[] = build();
export const TOTAL_POINTS = BOARD.reduce((n, t) => n + t.points, 0);

export const tileAt = (q: number, r: number): Tile | undefined => BOARD.find((t) => t.q === q && t.r === r);

const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;
export function neighbors(index: number): number[] {
  const t = BOARD[index];
  if (!t) return [];
  return DIRS.map(([dq, dr]) => tileAt(t.q + dq, t.r + dr)?.index).filter((i): i is number => i !== undefined);
}
