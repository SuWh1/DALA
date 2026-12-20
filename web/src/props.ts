import type { TileKind } from '../../src/core/board.js';

const INK = '#2a2140';

const YURT = `<ellipse cy="2" rx="15" ry="6" fill="rgba(0,0,0,.15)"/><path d="M-12 1 L-12 -7 Q0 -21 12 -7 L12 1 Z" fill="#fffaf0" stroke="${INK}" stroke-width="2"/><path d="M-12 -5 Q0 -9 12 -5" stroke="#e53935" stroke-width="3" fill="none"/><path d="M-3 1 L-3 -6 L3 -6 L3 1" fill="#c62828" stroke="${INK}" stroke-width="1.5"/>`;

const mountain = (cap: string): string =>
  `<ellipse cy="2" rx="17" ry="5" fill="rgba(0,0,0,.15)"/><path d="M-16 2 L0 -24 L0 2 Z" fill="#a1887f" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M0 -24 L16 2 L0 2 Z" fill="#795548" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M-5 -16 L0 -24 L5 -16 L2 -14 L0 -17 L-3 -14 Z" fill="${cap}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;

const ART: Record<TileKind, string> = {
  aul: YURT,
  peak: `<g transform="scale(1.6)">${mountain('#ffd54f')}</g>`,
  mountain: mountain('#fff'),
  hills: `<path d="M-16 3 Q-9 -10 -2 3 Z" fill="#558b2f" stroke="${INK}" stroke-width="1.8"/><path d="M-6 3 Q3 -14 12 3 Z" fill="#689f38" stroke="${INK}" stroke-width="1.8"/>`,
  sand: '<path d="M-14 2 Q-7 -6 0 2 Q7 -4 14 2" fill="none" stroke="#c99a3b" stroke-width="2.2" stroke-linecap="round"/>',
  lake: '<path d="M-8 -2 q4 -3 8 0 t8 0 M-4 4 q4 -3 8 0 t8 0" fill="none" stroke="#e1f5fe" stroke-width="2" stroke-linecap="round"/>',
  steppe: '<path d="M-6 2 l-2 -7 M-6 2 l1 -8 M-6 2 l3 -6 M5 -2 l-1 -6 M5 -2 l2 -6" stroke="#5d9b2f" stroke-width="1.8" stroke-linecap="round"/>',
};

export const propArt = (kind: TileKind): string => ART[kind];

export const flagArt = (color: string, mine: boolean): string =>
  `<g class="flag${mine ? ' mine' : ''}" transform="translate(8,-4)"><path d="M0 0 V-34" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/><path class="cloth" d="M1 -34 Q10 -30 18 -33 Q12 -27 19 -21 Q10 -23 1 -22 Z" fill="${color}" stroke="${mine ? '#fff' : INK}" stroke-width="${mine ? 2.6 : 2}" stroke-linejoin="round"/></g>`;

export const HIDDEN_FLAG = `<g class="hidden-flag"><path d="M0 0 V-34" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/><path d="M1 -34 Q10 -30 18 -33 Q12 -27 19 -21 Q10 -23 1 -22 Z" fill="#fff6e2" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><text x="9.5" y="-23.6" text-anchor="middle" font-family="Lilita One" font-size="11" fill="${INK}">?</text></g>`;


export const ARROW = `<path d="M-11 -12 H11 V0 H19 L0 18 L-19 0 H-11 Z" fill="#ffc83d" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;

export const CLOUD = '<ellipse rx="46" ry="16"/><ellipse cx="-24" cy="-8" rx="22" ry="16"/><ellipse cx="14" cy="-12" rx="26" ry="20"/>';
