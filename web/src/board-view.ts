import { BOARD, type Tile, type TileKind } from '../../src/core/board.js';
import type { PublicFight, PublicTile } from '../../src/core/public.js';
import { clink, pluck } from './sound.js';
import { taz } from './format.js';

const SIZE = 48;
const SQ3 = Math.sqrt(3);
const FRAME_R = 312;
const BAND = 26;
const NS = 'http://www.w3.org/2000/svg';

export const center = (t: Tile): { x: number; y: number } => ({ x: SIZE * SQ3 * (t.q + t.r / 2), y: SIZE * 1.5 * t.r });

const hexPts = (s: number, flat = false): string =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i + (flat ? 0 : -30));
    return `${(s * Math.cos(a)).toFixed(2)},${(s * Math.sin(a)).toFixed(2)}`;
  }).join(' ');

const GLYPH: Partial<Record<TileKind, string>> = {
  aul: '<path class="g-fill" d="M-10 5 L-10 0 Q0 -11 10 0 L10 5 Z"/><path class="g-cut" d="M-2.2 5 V0 H2.2 V5"/><circle class="g-cut" cx="0" cy="-6.4" r="1.6"/>',
  peak: '<path class="g-gold" d="M-13 7 L-4 -8 L0 -2 L4 -6 L13 7 Z"/><path class="g-snow" d="M-4 -8 L-6.6 -3.6 L-1.8 -3.4 Z M4 -6 L2.4 -3.2 L5.8 -3.2 Z"/>',
  mountain: '<path class="g-line" d="M-9 5 L-2 -6 L2 -1 L4 -3 L9 5"/>',
  hills: '<path class="g-line" d="M-10 4 Q-5 -3 0 4 M-2 4 Q3 -1 8 4"/>',
  lake: '<path class="g-line" d="M-9 -1 q2.2 -2.2 4.5 0 t4.5 0 t4.5 0 t4.5 0 M-6 4 q2.2 -2.2 4.5 0 t4.5 0 t4.5 0"/>',
  sand: '<path class="g-line" d="M-10 4 Q-4 -3 2 4 M0 1 Q5 -2 10 3"/>',
};
const GRASS = '<path class="g-line faint" d="M-4 4 L-5 -1 M0 4 V-3 M4 4 L5 -1"/>';
const POUCH = '<path class="pouch-body" d="M-7 -1 C-9 6 -5 9 0 9 C5 9 9 6 7 -1 C5 -4 -5 -4 -7 -1 Z"/><path class="pouch-tie" d="M-4 -3 Q0 -6 4 -3 M0 -4.6 L-2.6 -9 M0 -4.6 L2.6 -9"/>';
const HORN = 'M0 9 V2 C0 -3 -5 -5 -8.5 -3 C-12 -1 -11 4 -7.5 4.5 C-5 5 -4 2 -5.6 1 M0 2 C0 -3 5 -5 8.5 -3 C12 -1 11 4 7.5 4.5 C5 5 4 2 5.6 1';

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, html = ''): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (html) node.innerHTML = html;
  return node;
}

function frame(): SVGGElement {
  const g = el('g', { class: 'frame' });
  g.append(el('polygon', { class: 'band', points: hexPts(FRAME_R, true) }));
  g.append(el('polygon', { class: 'band-inner', points: hexPts(FRAME_R - BAND, true) }));
  g.append(el('polygon', { class: 'band-stitch', points: hexPts(FRAME_R - 4, true) }));
  g.append(el('polygon', { class: 'band-stitch', points: hexPts(FRAME_R - BAND + 4, true) }));
  const mid = FRAME_R - BAND / 2;
  for (let side = 0; side < 6; side += 1) {
    const a0 = (Math.PI / 3) * side;
    const a1 = (Math.PI / 3) * (side + 1);
    const p0 = { x: mid * Math.cos(a0), y: mid * Math.sin(a0) };
    const p1 = { x: mid * Math.cos(a1), y: mid * Math.sin(a1) };
    const angle = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    const count = 7;
    for (let k = 1; k < count; k += 1) {
      const t = k / count;
      const x = p0.x + (p1.x - p0.x) * t;
      const y = p0.y + (p1.y - p0.y) * t;
      g.append(el('path', { class: 'horn', d: HORN, transform: `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(0.9)` }));
    }
    g.append(el('rect', { class: 'tumar', x: -4, y: -4, width: 8, height: 8, transform: `translate(${p0.x.toFixed(1)},${p0.y.toFixed(1)}) rotate(45)` }));
  }
  return g;
}

function tileNode(t: Tile): SVGGElement {
  const { x, y } = center(t);
  const g = el('g', { class: `hex k-${t.kind}`, 'data-i': t.index, transform: `translate(${x.toFixed(2)},${y.toFixed(2)})`, tabindex: 0, role: 'button' });
  g.setAttribute('aria-label', label(t));
  g.style.setProperty('--ring', String(Math.max(Math.abs(t.q), Math.abs(t.r), Math.abs(t.q + t.r))));
  g.append(el('polygon', { class: 'base', points: hexPts(SIZE - 1.6) }));
  g.append(el('polygon', { class: 'patch', points: hexPts(SIZE - 6) }));
  g.append(el('polygon', { class: 'stitch', points: hexPts(SIZE - 11) }));
  const glyph = GLYPH[t.kind] ?? (t.index % 3 === 0 ? GRASS : '');
  if (glyph) g.append(el('g', { class: 'glyph' }, glyph));
  const pips = el('g', { class: 'pips', transform: `translate(0,${SIZE * 0.56})` });
  for (let p = 0; p < t.points; p += 1) pips.append(el('circle', { cx: (p - (t.points - 1) / 2) * 6, cy: 0, r: 1.7 }));
  g.append(pips);
  g.append(el('polygon', { class: 'ring', points: hexPts(SIZE - 2.5) }));
  return g;
}

export function label(t: Tile): string {
  if (t.name) return t.name;
  return { steppe: 'Open steppe', hills: 'Hills', mountain: 'Mountain pass', lake: 'Lake shore', sand: 'Sand dunes', aul: 'Aul', peak: 'Peak' }[t.kind];
}

export interface BoardView {
  svg: SVGSVGElement;
  paint: (board: PublicTile[], colorOf: (id: string) => number) => void;
  select: (i: number | null) => void;
  ghosts: (tiles: number[]) => void;
  reveal: (fights: PublicFight[], colorOf: (id: string) => number) => Promise<void>;
}

export function createBoard(onPick: (i: number) => void): BoardView {
  const svg = el('svg', { class: 'board', viewBox: `${-FRAME_R - 8} ${-FRAME_R * 0.88 - 8} ${(FRAME_R + 8) * 2} ${(FRAME_R * 0.88 + 8) * 2}`, role: 'group' });
  svg.setAttribute('aria-label', 'The steppe');
  svg.append(el('defs', {}, `
    <radialGradient id="fogGrad" cx="50%" cy="50%" r="60%"><stop offset="0%" stop-color="var(--fog)" stop-opacity="0.95"/><stop offset="100%" stop-color="var(--fog)" stop-opacity="0.6"/></radialGradient>
    <filter id="feltTex" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.16 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`));
  svg.append(frame());
  const tiles = el('g', { class: 'tiles' });
  const nodes = BOARD.map((t) => {
    const n = tileNode(t);
    tiles.append(n);
    return n;
  });
  svg.append(tiles);
  svg.append(el('polygon', { class: 'texture', points: hexPts(FRAME_R, true), filter: 'url(#feltTex)' }));
  const ghostLayer = el('g', { class: 'ghosts' });
  const fx = el('g', { class: 'fx' });
  const fog = el('polygon', { class: 'fog', points: hexPts(FRAME_R - BAND, true), fill: 'url(#fogGrad)' });
  svg.append(ghostLayer, fx, fog);

  const pick = (e: Event): void => {
    const g = (e.target as Element).closest('.hex');
    if (g) onPick(Number(g.getAttribute('data-i')));
  };
  tiles.addEventListener('click', pick);
  tiles.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
      e.preventDefault();
      pick(e);
    }
  });

  const paint: BoardView['paint'] = (board, colorOf) => {
    board.forEach((t, i) => {
      const n = nodes[i];
      if (!n) return;
      n.classList.toggle('owned', t.owner !== null);
      if (t.owner !== null) n.style.setProperty('--pc', `var(--p${colorOf(t.owner) % 12})`);
      else n.style.removeProperty('--pc');
    });
  };

  const select: BoardView['select'] = (i) => nodes.forEach((n, k) => n.classList.toggle('selected', k === i));

  const ghosts: BoardView['ghosts'] = (list) => {
    ghostLayer.innerHTML = '';
    for (const i of new Set(list)) {
      const t = BOARD[i];
      if (!t) continue;
      const { x, y } = center(t);
      ghostLayer.append(el('g', { class: 'ghost', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` }, `<polygon class="ghost-ring" points="${hexPts(SIZE - 4)}"/><g transform="translate(0,-2) scale(1.05)">${POUCH}</g>`));
    }
  };

  const reveal: BoardView['reveal'] = (fights, colorOf) =>
    new Promise((resolve) => {
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced || fights.length === 0) {
        resolve();
        return;
      }
      svg.classList.remove('revealing');
      void svg.getBoundingClientRect();
      svg.classList.add('revealing');
      fx.innerHTML = '';
      fights.forEach((f, k) => {
        const t = BOARD[f.tile];
        if (!t) return;
        const { x, y } = center(t);
        const delay = 450 + k * 70;
        const top = f.bids[0];
        const color = top ? `var(--p${colorOf(top.player) % 12})` : 'var(--gold)';
        const g = el('g', { class: 'drop', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`, style: `--d:${delay}ms;--pc:${color}` }, `<g class="drop-in">${POUCH}</g>`);
        const contested = f.bids.length > 1 || f.before.owner !== null;
        if (contested) g.classList.add('clash');
        f.bids.slice(0, 2).forEach((b, j) => {
          g.append(el('text', { class: 'bid', x: j === 0 ? 0 : 0, y: j === 0 ? -SIZE * 0.42 : SIZE * 0.36, style: `--d:${delay + 700 + j * 120}ms;fill:var(--p${colorOf(b.player) % 12})` }, taz(b.total, 3)));
        });
        fx.append(g);
        clink(delay / 1000);
      });
      const captured = fights.filter((f) => f.winner !== null).map((f) => f.tile);
      setTimeout(() => {
        captured.forEach((i) => nodes[i]?.classList.add('captured'));
        if (captured.length) pluck(220, 0, 0.35);
      }, 2000);
      setTimeout(() => {
        svg.classList.remove('revealing');
        fx.innerHTML = '';
        captured.forEach((i) => nodes[i]?.classList.remove('captured'));
        resolve();
      }, 3800);
    });

  return { svg, paint, select, ghosts, reveal };
}
