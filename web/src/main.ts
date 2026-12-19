import '@fontsource/alegreya-sc/500.css';
import '@fontsource/alegreya-sc/700.css';
import '@fontsource/alegreya-sans/400.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/700.css';
import './style.css';
import { BOARD } from '../../src/core/board.js';
import type { PublicState } from '../../src/core/public.js';
import { createBoard, label } from './board-view.js';
import { esc } from './format.js';
import { renderBanners, renderBell, renderKazan, renderPouches } from './hud.js';
import { local, saveLocal } from './local.js';
import { checkPanel, finalPanel, howTo } from './overlays.js';
import { closeSheet, initSheet, openSheet, refreshSheet, sheetTile } from './sheet.js';
import { bell, tick, toggleMute } from './sound.js';
import { onConnection, onState, serverNow, startFeed, startPolling, state } from './state.js';
import { createPractice } from './practice.js';
import { setPracticePay } from './sheet.js';

const THEMES = ['felt', 'night', 'ink'] as const;
const BELL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c-3.3 0-6 2.7-6 6v4l-2 3h16l-2-3V9c0-3.3-2.7-6-6-6z"/><path d="M10 18a2 2 0 0 0 4 0"/></svg>';
const KAZAN_ICON = '<svg viewBox="0 0 32 28" aria-hidden="true"><path class="k-body" d="M4 11h24c0 8-5 14-12 14S4 19 4 11z"/><path class="k-rim" d="M2 9.5h28M9 9c0-3 3-5 7-5s7 2 7 5"/><path class="k-ear" d="M4 13c-2.5 0-3-3 0-3M28 13c2.5 0 3-3 0-3"/></svg>';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('missing #app');

const params = new URLSearchParams(location.search);
const practice = params.has('practice') ? createPractice() : null;
const startTheme = THEMES.find((t) => t === params.get('theme')) ?? THEMES.find((t) => t === local().theme) ?? 'felt';

app.innerHTML = `
  <header class="top">
    <div class="brand-row"><a class="brand" href="/" aria-label="DALA home">Dala</a>${practice ? '<a class="pill" href="/">Practice · leave</a>' : ''}</div>
    <div class="bell loading" role="timer" aria-live="off">${BELL_ICON}<div><b class="count"></b><span class="cap"></span></div></div>
    <div class="kazan loading">${KAZAN_ICON}<div><b class="amount"></b><span class="cap"></span></div></div>
  </header>
  <main class="stage"><div class="tilt"></div></main>
  <aside class="banners" aria-label="Banners"></aside>
  <div class="pouches" aria-live="polite"></div>
  <nav class="tools" aria-label="Game menu">
    <button class="icon" data-act="howto" aria-label="How to play">?</button>
    <a class="icon" href="#/check" aria-label="Check it yourself"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg></a>
    <button class="icon" data-act="sound" aria-label="Sound"></button>
    ${practice ? '' : '<a class="icon" href="/?practice" aria-label="Practice round"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/></svg></a>'}
    <span class="themes" role="radiogroup" aria-label="Look">${THEMES.map((t) => `<button class="theme-dot t-${t}" data-theme="${t}" role="radio" aria-label="${t}"></button>`).join('')}</span>
    <span class="conn" hidden>Referee away. Retrying.</span>
  </nav>
  <section class="sheet panel" hidden aria-live="polite"></section>
  <div class="toast" role="status"></div>
  <section class="overlay" hidden></section>
`;

const $ = <T extends HTMLElement>(sel: string): T => {
  const node = app.querySelector<T>(sel);
  if (!node) throw new Error(`missing ${sel}`);
  return node;
};
const bellEl = $('.bell');
const kazanEl = $('.kazan');
const bannersEl = $('.banners');
const pouchesEl = $('.pouches');
const overlay = $('.overlay');
const toastEl = $('.toast');

function setTheme(t: string): void {
  document.documentElement.dataset.theme = t;
  saveLocal({ theme: t });
  app?.querySelectorAll<HTMLElement>('.theme-dot').forEach((d) => d.setAttribute('aria-checked', String(d.dataset.theme === t)));
}
setTheme(startTheme);

function soundIcon(): void {
  $('[data-act="sound"]').innerHTML = local().muted
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6M21 9l-4 6"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
}
soundIcon();

const colorOf = (id: string): number => state()?.players.find((p) => p.id === id)?.color ?? Number(id.slice(1)) ?? 0;
const board = createBoard((i) => {
  board.select(i);
  openSheet(i);
});
$('.tilt').append(board.svg);
initSheet($('.sheet'), () => board.select(null));

let toastTimer = 0;
function toast(html: string): void {
  toastEl.innerHTML = html;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('on'), 5200);
}

function showOverlay(html: string): void {
  overlay.innerHTML = html;
  overlay.hidden = false;
}
function hideOverlay(): void {
  overlay.hidden = true;
  overlay.innerHTML = '';
}

function route(): void {
  if (location.hash.startsWith('#/check')) showOverlay(checkPanel(state()));
  else if (!overlay.querySelector('.howto, .final')) hideOverlay();
}
window.addEventListener('hashchange', route);

let finalShown = false;
let revealing = false;

function myGhosts(s: PublicState): number[] {
  if (!s.game) return [];
  const key = `${s.game.id}:${s.game.startAtSec}`;
  return local()
    .moves.filter((m) => m.gameKey === key && m.turn > s.turnsResolved && (s.sealed[m.turn] ?? []).includes(m.tag))
    .map((m) => m.tile);
}

function myOutcome(s: PublicState, turn: number): string | null {
  const h = s.history.find((x) => x.turn === turn);
  const mine = new Set(local().moves.map((m) => m.tag));
  const lines = (h?.moves ?? [])
    .filter((m) => mine.has(m.tag))
    .map((m) => {
      const t = m.tile === null ? undefined : BOARD[m.tile];
      const name = t ? label(t) : 'your tile';
      if (!m.counted) return `Your pouch for ${esc(name)} did not count.`;
      const won = h?.fights.find((f) => f.tile === m.tile && f.after.owner === m.player);
      return won ? `You hold ${esc(name)}.` : `You were outbid on ${esc(name)}.`;
    });
  return lines.length ? lines.join(' ') : null;
}

function captureLine(s: PublicState, turn: number): string {
  const h = s.history.find((x) => x.turn === turn);
  const taken = (h?.fights ?? []).filter((f) => f.winner);
  if (!h || h.moves.length === 0) return `Bell ${turn}. The steppe stayed quiet.`;
  const first = taken[0];
  const who = first ? s.players.find((p) => p.id === first.winner)?.banner : null;
  const t = first ? BOARD[first.tile] : undefined;
  if (!first || !who || !t) return `Bell ${turn}. Every banner held.`;
  return `Bell ${turn}. ${esc(who)} took ${esc(label(t))}${taken.length > 1 ? ` and ${taken.length - 1} more tile${taken.length > 2 ? 's' : ''} changed hands` : ''}.`;
}

function paintAll(s: PublicState): void {
  board.paint(s.board, colorOf);
  board.ghosts(myGhosts(s));
  renderKazan(kazanEl, s);
  renderBanners(bannersEl, s);
  renderPouches(pouchesEl, s);
  refreshSheet();
  if (location.hash.startsWith('#/check')) {
    const scroll = overlay.scrollTop;
    showOverlay(checkPanel(s));
    overlay.scrollTop = scroll;
  }
  if (s.game && s.phase === 'over' && s.turnsResolved >= s.game.turns && !finalShown && !location.hash.startsWith('#/check')) {
    finalShown = true;
    showOverlay(finalPanel(s));
  }
}

onState((s, prev) => {
  document.body.classList.remove('booting');
  const fresh = prev !== null && prev.game?.id === s.game?.id && s.turnsResolved > prev.turnsResolved;
  if (!fresh || revealing) {
    if (!revealing) paintAll(s);
    return;
  }
  revealing = true;
  const turn = s.turnsResolved;
  const fights = s.history.find((h) => h.turn === turn)?.fights ?? [];
  const finish = (): void => {
    revealing = false;
    const latest = state() ?? s;
    paintAll(latest);
    toast(myOutcome(latest, turn) ?? captureLine(latest, turn));
  };
  try {
    bell();
  } catch {
    // no audio in this browser
  }
  board.ghosts([]);
  board.paint(prev.board, colorOf);
  setTimeout(() => board.paint(s.board, colorOf), 2000);
  board.reveal(fights, colorOf).then(finish, finish);
});
onConnection((ok) => {
  $('.conn').hidden = ok;
});

let lastSecond = -1;
setInterval(() => {
  const s = state();
  renderBell(bellEl, s);
  const left = s?.bellAtSec ? Math.ceil(s.bellAtSec - serverNow()) : -1;
  if (left !== lastSecond && left > 0 && left <= 5) tick();
  lastSecond = left;
}, 250);

app.addEventListener('click', (e) => {
  const target = (e.target as Element).closest<HTMLElement>('[data-act],[data-theme]');
  if (!target) {
    if (e.target === overlay) location.hash.startsWith('#/check') ? (location.hash = '#/') : hideOverlay();
    return;
  }
  if (target.dataset.theme) return setTheme(target.dataset.theme);
  const act = target.dataset.act;
  if (act === 'howto') showOverlay(howTo());
  if (act === 'dismiss') {
    saveLocal({ seenHowTo: true });
    hideOverlay();
  }
  if (act === 'sound') {
    toggleMute();
    soundIcon();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!overlay.hidden) location.hash.startsWith('#/check') ? (location.hash = '#/') : hideOverlay();
  else if (sheetTile() !== null) closeSheet();
});

document.body.classList.add('booting');
if (!local().seenHowTo && !location.hash.startsWith('#/check')) showOverlay(howTo());
route();
if (practice) {
  setPracticePay(practice.pay);
  startFeed(practice.tick);
} else {
  startPolling();
}
