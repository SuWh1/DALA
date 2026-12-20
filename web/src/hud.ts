import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { barPlayers, clock, esc, localTime, ordinal, taz } from './format.js';
import { bidThisBell, me } from './local.js';
import { playerColor } from './board-view.js';
import { HIDDEN_FLAG } from './props.js';
import { practiceHref } from './overlays.js';
import { serverNow } from './state.js';

const BAR_SIZE = 4;

const shown = new WeakMap<HTMLElement, string>();

/** State arrives every second; rewriting unchanged markup would restart every entrance animation. */
export const forgetHtml = (root: HTMLElement): boolean => shown.delete(root);

export function setHtml(root: HTMLElement, html: string): void {
  if (shown.get(root) === html) return;
  shown.set(root, html);
  root.innerHTML = html;
}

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
    return { count: 'Done', cap: top ? `${top.banner} ${top.banner === 'You' ? 'hold' : 'holds'} the steppe` : 'Nobody claimed the steppe', urgent: false };
  }
  const lastBell = bellAt(g, g.turns);
  if (now >= lastBell) return { count: '0:00', cap: 'Final bell. Opening every bid', urgent: false };
  const turn = s.turn ?? 1;
  const next = bellAt(g, turn);
  const left = next - now;
  if (left <= 0 || s.turnsResolved < turn - 1) return { count: '0:00', cap: 'The bell rang. Opening every bid', urgent: false };
  if (now < g.startAtSec) return { count: clock(left), cap: `until the first bell at ${localTime(next)}`, urgent: false };
  if (s.phase === 'last-call') return { count: clock(left), cap: `Last call. New flags ride bell ${Math.min(turn + 1, g.turns)}`, urgent: true };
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
    setHtml(root, `<a class="btn primary" href="${practiceHref()}">Play again</a>`);
    return;
  }
  const turn = s.seal?.turn ?? null;
  if (!turn) {
    setHtml(root, '');
    return;
  }
  const moved = bidThisBell(s);
  setHtml(root, `<span class="cap${moved ? '' : ' cta'}">${moved ? `Your flag is hidden. It shows at bell ${turn}.` : `${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} a region to plant your flag`}</span>`);
}

export function renderBids(root: HTMLElement, s: PublicState): void {
  const n = s.seal ? (s.sealed[s.seal.turn] ?? []).length : 0;
  setHtml(root, n ? `<svg viewBox="-3 -38 26 40" aria-hidden="true">${HIDDEN_FLAG}</svg>${n} hidden bid${n === 1 ? '' : 's'}` : '');
}

export function renderBanners(root: HTMLElement, s: PublicState): void {
  const mine = me(s);
  if (s.players.length === 0) {
    const waiting = s.seal ? (s.sealed[s.seal.turn] ?? []).length > 0 : false;
    setHtml(root, `<p class="empty">${waiting ? 'No land taken yet. Bids open at the bell.' : 'No flags yet. Be the first.'}</p>`);
    return;
  }
  setHtml(root, `<ol>${barPlayers(s.players, mine, BAR_SIZE)
    .map(
      (p) => `<li class="${mine.has(p.id) ? 'me' : ''}" data-id="${esc(p.id)}">${mine.has(p.id) ? `<span class="rank">${ordinal(s.players.indexOf(p) + 1)}</span>` : ''}<span class="sw" style="--pc:${playerColor(p.color)}"></span><span class="nm">${esc(p.banner)}${mine.has(p.id) && p.banner.toLowerCase() !== 'you' ? '<span class="you">you</span>' : ''}</span><span class="pt">${p.points}</span></li>`,
    )
    .join('')}<li class="all"><a href="#/riders" aria-label="All ${s.players.length} riders">All ${s.players.length}</a></li></ol>`);
}
