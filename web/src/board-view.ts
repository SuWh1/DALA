import { BOARD, type Tile, type TileKind } from '../../src/core/board.js';
import type { PublicFight, PublicTile } from '../../src/core/public.js';
import { taz } from './format.js';
import { KZ_BOX, KZ_CELLS, KZ_OUTLINE, type MapCell } from './kz-map.js';
import { ARROW, CLOUD, HIDDEN_FLAG, flagArt, propArt } from './props.js';
import { play } from './sound.js';

const NS = 'http://www.w3.org/2000/svg';
const TILT = 0.62;
const DEPTH = 20;
const LIFT = 5;
const PROP_SCALE = 0.6;
const TM = `matrix(1,0,0,${TILT},0,0)`;
const HAIRLINE = 'vector-effect="non-scaling-stroke"';
const GROUND: Record<TileKind, string> = { steppe: '#9bd35a', hills: '#7cc04b', mountain: '#b8a88f', lake: '#4fc3f7', sand: '#f3d27a', aul: '#a8dc6a', peak: '#c9b89a' };
const CELL = new Map(KZ_CELLS.map((c) => [c.tile, c]));
const [X0, Y0, X1, Y1] = KZ_BOX;

export const playerColor = (color: number): string => `var(--p${color % 12})`;

export function label(t: Tile): string {
  if (t.name) return t.name;
  return { steppe: 'Open steppe', hills: 'Hills', mountain: 'Mountains', lake: 'Lake shore', sand: 'Desert', aul: 'Aul', peak: 'Peak' }[t.kind];
}

const at = (c: MapCell): { x: number; y: number } => ({ x: c.x, y: c.y * TILT });

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, html = ''): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (html) node.innerHTML = html;
  return node;
}

function strata(d: number, lit: boolean): string {
  if (d <= 2) return lit ? '#c5ec84' : '#6aa83a';
  if (d > DEPTH - 3) return lit ? '#b98252' : '#5d3f24';
  const band = Math.floor(d / 4) % 2 === 1;
  if (lit) return band ? '#e8b273' : '#f2c486';
  return band ? '#8d5f35' : '#9c6b3c';
}

const slab = (d: string, fill: string, dy: number, cls = ''): SVGGElement =>
  el('g', { transform: `translate(0,${dy})`, ...(cls ? { class: cls } : {}) }, `<g transform="${TM}" clip-path="url(#kz-clip)"><path d="${d}" fill="${fill}"/></g>`);

function cliff(): SVGGElement {
  const g = el('g', { class: 'cliff', 'aria-hidden': 'true' });
  for (let d = DEPTH; d >= 0; d -= 2) g.append(el('g', { transform: `translate(0,${d})` }, `<g transform="${TM}"><path d="${KZ_OUTLINE}" fill="${strata(d, false)}"/></g>`));
  return g;
}

function clouds(): SVGGElement {
  const g = el('g', { class: 'clouds', 'aria-hidden': 'true' });
  const base = Y1 * TILT + DEPTH;
  for (const [x, y, s] of [[X0 + 20, base + 4, 0.5], [X1 - 40, base + 8, 0.45], [20, base + 14, 0.6], [-70, base + 10, 0.35]] as const) {
    g.append(el('g', { class: 'cloud', transform: `translate(${x},${y}) scale(${s})` }, CLOUD));
  }
  return g;
}

function fieldNode(c: MapCell): SVGGElement {
  const t = BOARD[c.tile];
  const g = el('g', { class: `field k-${t?.kind ?? 'steppe'}`, 'data-i': c.tile, tabindex: 0, role: 'button' });
  if (t) g.setAttribute('aria-label', `${label(t)}, ${t.points} point${t.points > 1 ? 's' : ''}`);
  g.style.setProperty('--ring', String(Math.round(Math.hypot(c.x, c.y) / 40)));
  g.innerHTML = `<path class="ground" d="${c.d}" fill="${GROUND[t?.kind ?? 'steppe']}" ${HAIRLINE}/><path class="own" d="${c.d}" ${HAIRLINE}/><path class="hi" d="${c.d}"/>`;
  return g;
}

export interface BoardView {
  svg: SVGSVGElement;
  paint: (board: PublicTile[], colorOf: (id: string) => number, mine?: ReadonlySet<string>) => void;
  select: (i: number | null) => void;
  ghosts: (tiles: number[]) => void;
  reveal: (fights: PublicFight[], colorOf: (id: string) => number) => Promise<void>;
}

export function createBoard(onPick: (i: number) => void): BoardView {
  const svg = el('svg', { class: 'board', viewBox: `${X0 - 16} ${Y0 * TILT - 40} ${X1 - X0 + 32} ${(Y1 - Y0) * TILT + DEPTH + 56}`, role: 'group' });
  svg.setAttribute('aria-label', 'The steppe of Kazakhstan');
  svg.append(el('defs', {}, `<clipPath id="kz-clip"><path d="${KZ_OUTLINE}"/></clipPath>`));
  svg.append(clouds(), cliff());
  const liftCliff = el('g', { class: 'lift-cliff', 'aria-hidden': 'true' });
  const tiles = el('g', { class: 'tiles', transform: TM, 'clip-path': 'url(#kz-clip)' });
  const nodes = new Map<number, SVGGElement>();
  for (const c of KZ_CELLS) {
    const n = fieldNode(c);
    nodes.set(c.tile, n);
    tiles.append(n);
  }
  const rim = el('g', { transform: TM, 'aria-hidden': 'true' }, `<path class="rim" d="${KZ_OUTLINE}" ${HAIRLINE}/>`);
  const liftLayer = el('g', { class: 'lift-layer', 'aria-hidden': 'true' });
  const propLayer = el('g', { class: 'props', 'aria-hidden': 'true' });
  const labelLayer = el('g', { class: 'labels', 'aria-hidden': 'true' });
  const ghostLayer = el('g', { class: 'ghosts', 'aria-hidden': 'true' });
  const fx = el('g', { class: 'fx', 'aria-hidden': 'true' });
  const pointer = el('g', { class: 'pointer', 'aria-hidden': 'true' });
  svg.append(liftCliff, tiles, rim, liftLayer, propLayer, labelLayer, ghostLayer, fx, pointer);

  let board: PublicTile[] = [];
  let colorOf: (id: string) => number = () => 0;
  let mine: ReadonlySet<string> = new Set();
  let picked: number | null = null;
  let shownOwners = new Map<number, string | null>();
  let paintedKey = '';

  const ownerColor = (i: number): string | null => {
    const owner = board[i]?.owner;
    return owner ? playerColor(colorOf(owner)) : null;
  };

  function drawProps(planted: ReadonlySet<number>): void {
    propLayer.innerHTML = '';
    labelLayer.innerHTML = '';
    for (const c of [...KZ_CELLS].sort((a, b) => a.y - b.y)) {
      const t = BOARD[c.tile];
      if (!t) continue;
      const { x, y } = at(c);
      const owner = board[c.tile]?.owner ?? null;
      const color = ownerColor(c.tile);
      const flag = color && owner ? `<g class="${planted.has(c.tile) ? 'plant' : ''}">${flagArt(color, mine.has(owner))}</g>` : '';
      propLayer.append(el('g', { class: `prop k-${t.kind}${picked === c.tile ? ' up' : ''}`, 'data-i': c.tile, transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${PROP_SCALE})` }, `<g class="pin">${propArt(t.kind)}${flag}</g>`));
      if (t.kind === 'aul' || t.kind === 'peak') {
        labelLayer.append(el('g', { class: `label k-${t.kind}${picked === c.tile ? ' up' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${PROP_SCALE})` }, `<g class="pin"><text y="${t.kind === 'peak' ? 22 : 19}">${label(t)}</text></g>`));
      }
    }
  }

  function drawLift(): void {
    liftCliff.innerHTML = '';
    liftLayer.innerHTML = '';
    pointer.innerHTML = '';
    const c = picked === null ? undefined : CELL.get(picked);
    if (!c || picked === null) return;
    for (let d = DEPTH; d >= 2; d -= 2) liftCliff.append(slab(c.d, strata(d, true), d));
    const g = el('g', { class: 'lift', 'data-i': picked });
    for (let d = 0; d > -LIFT; d -= 1) g.append(slab(c.d, d === 0 ? '#e8b273' : '#f6d29a', d, 'side'));
    const ground = GROUND[BOARD[picked]?.kind ?? 'steppe'];
    const color = ownerColor(picked);
    g.append(el('g', { transform: `translate(0,${-LIFT})` }, `<g transform="${TM}" clip-path="url(#kz-clip)"><path d="${c.d}" fill="${ground}"/>${color ? `<path d="${c.d}" fill="${color}" fill-opacity=".5"/>` : ''}<path class="lit" d="${c.d}" ${HAIRLINE}/></g>`));
    liftLayer.append(g);
    const { x, y } = at(c);
    pointer.append(el('g', { transform: `translate(${x.toFixed(1)},${(y - LIFT - 20).toFixed(1)}) scale(.42)` }, `<g class="bob">${ARROW}</g>`));
  }

  function focus(i: number): void {
    const world = svg.parentElement;
    const c = CELL.get(i);
    if (!world || !c || world.scrollWidth <= world.clientWidth) return;
    const m = svg.getScreenCTM();
    if (!m) return;
    const sx = m.a * c.x + m.e - world.getBoundingClientRect().left;
    world.scrollTo({ left: world.scrollLeft + sx - world.clientWidth / 2, behavior: 'smooth' });
  }

  const pick = (e: Event): void => {
    const g = (e.target as Element).closest('.field');
    if (g) onPick(Number(g.getAttribute('data-i')));
  };
  tiles.addEventListener('click', pick);
  tiles.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
      e.preventDefault();
      pick(e);
    }
  });

  const paint: BoardView['paint'] = (next, colors, mineIds = new Set()) => {
    board = next;
    colorOf = colors;
    mine = mineIds;
    const planted = new Set<number>();
    next.forEach((t, i) => {
      const n = nodes.get(i);
      if (!n) return;
      n.classList.toggle('owned', t.owner !== null);
      if (t.owner !== null) n.style.setProperty('--pc', playerColor(colors(t.owner)));
      else n.style.removeProperty('--pc');
      if (shownOwners.size > 0 && t.owner !== null && shownOwners.get(i) !== t.owner) planted.add(i);
    });
    shownOwners = new Map(next.map((t, i) => [i, t.owner]));
    const key = next.map((t) => (t.owner ? `${t.owner}:${colors(t.owner)}:${mineIds.has(t.owner) ? 1 : 0}` : '')).join(',');
    if (key === paintedKey) return;
    paintedKey = key;
    drawProps(planted);
    drawLift();
  };

  const select: BoardView['select'] = (i) => {
    picked = i;
    nodes.forEach((n, k) => n.classList.toggle('selected', k === i));
    drawProps(new Set());
    drawLift();
    if (i !== null) focus(i);
  };

  const ghosts: BoardView['ghosts'] = (list) => {
    ghostLayer.innerHTML = '';
    for (const i of new Set(list)) {
      const c = CELL.get(i);
      if (!c) continue;
      const { x, y } = at(c);
      ghostLayer.append(el('g', { class: 'ghost', transform: `translate(${(x - 8).toFixed(1)},${y.toFixed(1)}) scale(${PROP_SCALE})` }, `<g class="bob">${HIDDEN_FLAG}</g>`));
    }
  };

  const reveal: BoardView['reveal'] = (fights, colors) =>
    new Promise((resolve) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || fights.length === 0) {
        resolve();
        return;
      }
      svg.classList.add('revealing');
      fx.innerHTML = '';
      fights.forEach((f, k) => {
        const c = CELL.get(f.tile);
        if (!c) return;
        const { x, y } = at(c);
        const delay = 150 + Math.min(k, 12) * 110;
        const top = f.bids[0];
        const g = el('g', { class: `drop${f.bids.length > 1 || f.before.owner !== null ? ' clash' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`, style: `--d:${delay}ms;--pc:${top ? playerColor(colors(top.player)) : 'var(--gold)'}` }, `<g class="drop-in" transform="scale(${PROP_SCALE})"><g transform="translate(8,-4)">${HIDDEN_FLAG}</g></g>`);
        f.bids.slice(0, 2).forEach((b, j) => {
          g.append(el('text', { class: 'bid', y: j === 0 ? -12 : 13, style: `--d:${delay + 500 + j * 120}ms;fill:${playerColor(colors(b.player))}` }, taz(b.total, 4)));
        });
        fx.append(g);
        play('open', delay / 1000);
      });
      const captured = fights.filter((f) => f.winner !== null).map((f) => f.tile);
      setTimeout(() => {
        captured.forEach((i) => nodes.get(i)?.classList.add('captured'));
        if (captured.length) play('capture');
      }, 1900);
      setTimeout(() => {
        svg.classList.remove('revealing');
        fx.innerHTML = '';
        captured.forEach((i) => nodes.get(i)?.classList.remove('captured'));
        resolve();
      }, 3600);
    });

  return { svg, paint, select, ghosts, reveal };
}
