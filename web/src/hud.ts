import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { clock, esc, localTime, taz } from './format.js';
import { bidThisBell, me, myTags } from './local.js';
import { serverNow } from './state.js';

const POUCH_SVG = '<svg viewBox="-10 -11 20 21" aria-hidden="true"><path class="pouch-body" d="M-7 -1 C-9 6 -5 9 0 9 C5 9 9 6 7 -1 C5 -4 -5 -4 -7 -1 Z"/><path class="pouch-tie" d="M-4 -3 Q0 -6 4 -3 M0 -4.6 L-2.6 -9 M0 -4.6 L2.6 -9"/></svg>';
const MAX_POUCHES = 9;

export interface BellText {
  count: string;
  cap: string;
  urgent: boolean;
}

export function bellText(s: PublicState | null): BellText {
  if (!s) return { count: '', cap: '', urgent: false };
  const g = s.game;
  if (!g) return { count: '--:--', cap: 'No game on the steppe yet', urgent: false };
  const now = serverNow();
  if (s.phase === 'over' && s.turnsResolved >= g.turns) {
    const top = s.players[0];
    return { count: 'Done', cap: top ? `${top.banner} holds the steppe` : 'Nobody claimed the steppe', urgent: false };
  }
  const lastBell = bellAt(g, g.turns);
  if (now >= lastBell) return { count: '0:00', cap: 'Final bell. Opening pouches', urgent: false };
  const turn = s.turn ?? 1;
  const next = bellAt(g, turn);
  const left = next - now;
  if (left <= 0 || s.turnsResolved < turn - 1) return { count: '0:00', cap: 'The bell rang. Opening pouches', urgent: false };
  if (now < g.startAtSec) return { count: clock(left), cap: `until the first bell at ${localTime(next)}`, urgent: false };
  if (s.phase === 'last-call') return { count: clock(left), cap: `Last call. New moves ride bell ${Math.min(turn + 1, g.turns)}`, urgent: true };
  return { count: clock(left), cap: `until bell ${turn} of ${g.turns}`, urgent: false };
}

export function renderBell(root: HTMLElement, s: PublicState | null): void {
  const t = bellText(s);
  const count = root.querySelector<HTMLElement>('.count');
  const cap = root.querySelector<HTMLElement>('.cap');
  if (!count || !cap) return;
  root.classList.toggle('urgent', t.urgent);
  root.classList.toggle('loading', s === null);
  count.textContent = t.count;
  cap.textContent = t.cap;
}

export function renderKazan(root: HTMLElement, s: PublicState): void {
  const amount = root.querySelector<HTMLElement>('.amount');
  const cap = root.querySelector<HTMLElement>('.cap');
  root.classList.remove('loading');
  if (amount) amount.textContent = `${taz(s.potZats, 3)} TAZ`;
  if (cap) cap.textContent = 'prize pot in test coins';
  root.title = s.prizes.length ? s.prizes.map((p, i) => `${i + 1}. ${taz(p.zats)} TAZ`).join('   ') : 'TAZ are free Zcash test coins. Every bid goes into the pot, and the top three split it 60 / 30 / 10.';
}

export function renderPouches(root: HTMLElement, s: PublicState): void {
  if (s.simulated && s.game && s.phase === 'over' && s.turnsResolved >= s.game.turns) {
    root.innerHTML = '<a class="btn primary" href="/?practice">Play again</a>';
    return;
  }
  const turn = s.seal?.turn ?? null;
  if (!turn) {
    root.innerHTML = '';
    return;
  }
  const tags = s.sealed[turn] ?? [];
  const mine = myTags(s);
  const moved = bidThisBell(s);
  const shown = tags.slice(0, MAX_POUCHES);
  const extra = tags.length - shown.length;
  const row = tags.length
    ? `<div class="pouch-row" title="${tags.length} hidden bid${tags.length === 1 ? '' : 's'} for bell ${turn}">${shown.map((t) => `<span class="pouch${mine.has(t) ? ' mine' : ''}">${POUCH_SVG}</span>`).join('')}${extra > 0 ? `<span class="more">+${extra}</span>` : ''}</div>`
    : '';
  root.innerHTML = `${row}<span class="cap${moved ? '' : ' cta'}">${moved ? `Your bid is in. It opens at bell ${turn}.` : `${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} a tile to place your bid`}</span>`;
}

export function renderBanners(root: HTMLElement, s: PublicState): void {
  const mine = me(s);
  if (s.players.length === 0) {
    root.innerHTML = '<p class="empty">No banners yet. Click a tile to plant yours.</p>';
    return;
  }
  root.innerHTML = `<ol>${s.players
    .slice(0, 10)
    .map(
      (p) => `<li class="${mine.has(p.id) ? 'me' : ''}" data-id="${p.id}"><span class="sw" style="--pc:var(--p${p.color % 12})"></span><span class="nm">${esc(p.banner)}${mine.has(p.id) && p.banner.toLowerCase() !== 'you' ? '<span class="you">you</span>' : ''}</span><span class="pt">${p.points}</span></li>`,
    )
    .join('')}</ol>${s.players.length > 10 ? `<p class="more">and ${s.players.length - 10} more</p>` : ''}`;
}
