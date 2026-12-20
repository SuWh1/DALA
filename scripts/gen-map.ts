// Run once: npm i --no-save d3-delaunay topojson-client world-atlas && npx tsx scripts/gen-map.ts
import { Delaunay } from 'd3-delaunay';
import * as topo from 'topojson-client';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { BOARD, type TileKind } from '../src/core/board.js';

type Pt = [number, number];
const require = createRequire(import.meta.url);
const world = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
const OUT = new URL('../web/src/kz-map.ts', import.meta.url);
const KAZAKHSTAN = '398';
const SCALE = 15;
const LAT0 = 48;
const LON0 = 67;

let seed = 7;
const rnd = (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

function inside(pt: Pt, ring: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function kmeans(ring: Pt[], box: number[], k: number): Pt[] {
  const samples: Pt[] = [];
  while (samples.length < 9000) {
    const p: Pt = [box[0]! + rnd() * (box[2]! - box[0]!), box[1]! + rnd() * (box[3]! - box[1]!)];
    if (inside(p, ring)) samples.push(p);
  }
  let seeds = samples.slice(0, k).map((p): Pt => [p[0], p[1]]);
  for (let it = 0; it < 40; it++) {
    const sum = seeds.map(() => [0, 0, 0]);
    for (const p of samples) {
      let best = 0;
      let bestD = Infinity;
      seeds.forEach((s, i) => {
        const d = (s[0] - p[0]) ** 2 + (s[1] - p[1]) ** 2;
        if (d < bestD) [bestD, best] = [d, i];
      });
      const acc = sum[best]!;
      acc[0]! += p[0];
      acc[1]! += p[1];
      acc[2]! += 1;
    }
    seeds = sum.map((s, i): Pt => (s[2] ? [s[0]! / s[2], s[1]! / s[2]] : seeds[i]!));
  }
  return seeds;
}

const svgPath = (poly: Pt[]): string => 'M' + poly.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
const proj = ([lon, lat]: Pt): Pt => [(lon - LON0) * Math.cos((LAT0 * Math.PI) / 180) * SCALE, -(lat - LAT0) * SCALE];
const target = (lon: number, lat: number, kind: TileKind, name = ''): { p: Pt; kind: TileKind; name: string } => ({ p: proj([lon, lat]), kind, name });

// Real places for the named tiles and the terrain; every other region is open steppe.
const TARGETS = [
  target(67.0, 48.7, 'peak'), target(69.4, 53.3, 'aul', 'Kokshe'), target(71.4, 51.2, 'aul', 'Saryarka'), target(77.0, 52.3, 'aul', 'Ertis'),
  target(78.4, 45.0, 'aul', 'Zhetisu'), target(68.3, 43.3, 'aul', 'Turan'), target(57.2, 50.3, 'aul', 'Akbulak'),
  target(52.0, 45.5, 'lake'), target(60.5, 45.8, 'lake'), target(74.5, 46.5, 'lake'),
  target(77.0, 43.3, 'mountain'), target(84.5, 49.0, 'mountain'), target(82.5, 47.2, 'mountain'), target(80.5, 45.2, 'mountain'),
  target(64.5, 43.0, 'sand'), target(71.5, 44.5, 'sand'), target(49.5, 47.5, 'sand'), target(55.5, 44.0, 'sand'),
  target(73.5, 49.5, 'hills'), target(76.0, 49.5, 'hills'), target(79.0, 50.5, 'hills'), target(64.5, 50.5, 'hills'),
  target(69.0, 50.0, 'hills'), target(81.0, 49.0, 'hills'), target(59.5, 48.0, 'hills'),
];

function assign(seeds: Pt[]): number[] {
  const kind: TileKind[] = seeds.map(() => 'steppe');
  const name: string[] = seeds.map(() => '');
  const taken = new Set<number>();
  for (const t of TARGETS) {
    let best = -1;
    let bestD = Infinity;
    seeds.forEach((s, i) => {
      const d = (s[0] - t.p[0]) ** 2 + (s[1] - t.p[1]) ** 2;
      if (!taken.has(i) && d < bestD) [bestD, best] = [d, i];
    });
    taken.add(best);
    kind[best] = t.kind;
    name[best] = t.name;
  }
  const pool = new Map<TileKind, number[]>();
  for (const t of BOARD) pool.set(t.kind, [...(pool.get(t.kind) ?? []), t.index]);
  return seeds.map((_, i) => {
    const list = pool.get(kind[i]!) ?? [];
    const at = name[i] ? list.findIndex((x) => BOARD[x]?.name === name[i]) : 0;
    const [tile] = list.splice(at, 1);
    if (tile === undefined) throw new Error(`no board tile left for ${kind[i]}`);
    return tile;
  });
}

const country = topo.feature(world, world.objects.countries).features.find((f: { id: string }) => f.id === KAZAKHSTAN);
const polys: Pt[][] = country.geometry.type === 'MultiPolygon' ? country.geometry.coordinates.map((p: Pt[][]) => p[0]) : [country.geometry.coordinates[0]];
const ring = polys.sort((a, b) => b.length - a.length)[0]!.map(proj);
const box = [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))];
const seeds = kmeans(ring, box, BOARD.length);
const tiles = assign(seeds);
const voronoi = Delaunay.from(seeds).voronoi([box[0]! - 50, box[1]! - 50, box[2]! + 50, box[3]! + 50]);
const cells = seeds.map((s, i) => ({ tile: tiles[i]!, d: svgPath(voronoi.cellPolygon(i) as Pt[]), x: Number(s[0].toFixed(1)), y: Number(s[1].toFixed(1)) }));
if (new Set(tiles).size !== BOARD.length) throw new Error('every board tile needs exactly one region');

writeFileSync(
  OUT,
  `// Generated by scripts/gen-map.ts from Natural Earth (public domain). Do not edit by hand.
export interface MapCell {
  tile: number;
  d: string;
  x: number;
  y: number;
}

export const KZ_OUTLINE = '${svgPath(ring)}';
export const KZ_BOX = [${box.map((v) => v.toFixed(1)).join(', ')}] as const;
export const KZ_CELLS: readonly MapCell[] = ${JSON.stringify(cells)};
`,
);
console.log('wrote', cells.length, 'regions');
