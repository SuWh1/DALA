import '@fontsource/lilita-one/400.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import './style.css';
import { BOARD } from '../../src/core/board.js';
import type { PublicState, PublicTile } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { createBoard, label } from './board-view.js';
import { esc } from './format.js';
import { renderBanners, renderBell, renderBids, renderKazan, renderPouches } from './hud.js';
import { bidThisBell, local, me, myTags, saveLocal } from './local.js';
import { checkPanel, finalPanel, gameClock, howTo, ridersPanel } from './overlays.js';
import { MAX_BOTS, PRACTICE_DEFAULTS, createPractice } from './practice.js';
import { LEVELS } from '../../src/referee/bot-brain.js';
import { closeSheet, initSheet, openSheet, refreshSheet, setPractice, sheetTile } from './sheet.js';
import { play, toggleMute, wakeAudio } from './sound.js';
import { onConnection, onState, serverNow, startFeed, startPolling, state } from './state.js';

const BELL_ICON = '<svg viewBox="0 0 34 34" aria-hidden="true"><path d="M17 4c-6 0-9 5-9 11v6l-3 4h24l-3-4v-6c0-6-3-11-9-11z"/><circle cx="17" cy="28" r="3"/></svg>';
const KAZAN_ICON = '<svg viewBox="0 0 32 28" aria-hidden="true"><path class="k-body" d="M4 11h24c0 8-5 14-12 14S4 19 4 11z"/><path class="k-rim" d="M2 9.5h28M9 9c0-3 3-5 7-5s7 2 7 5"/></svg>';
const SOUND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill off" d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
const MIN_BELL = 12;
const MAX_BELL = 120;
const OUTCOME_MS = 5200;

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('missing #app');

const params = new URLSearchParams(location.search);
const bellParam = Number(params.get('bell'));
const botsParam = Number(params.get('bots'));
const levelParam = params.get('level');
const settings = {
  bots: Number.isInteger(botsParam) && botsParam >= 1 && botsParam <= MAX_BOTS ? botsParam : PRACTICE_DEFAULTS.bots,
  level: LEVELS.find((l) => l === levelParam) ?? PRACTICE_DEFAULTS.level,
  bell: bellParam >= MIN_BELL && bellParam <= MAX_BELL ? bellParam : PRACTICE_DEFAULTS.bell,
};
const practice = params.has('practice') ? createPractice({ turnSeconds: settings.bell, bots: settings.bots, level: settings.level }) : null;
const practiceSettings = practice ? settings : null;

app.innerHTML = `
  <header class="top">
    <div class="brand-row"><a class="brand" href="/" aria-label="DALA home">DALA</a>${practice ? '<a class="pill" href="/">Practice · leave</a>' : ''}</div>
    <aside class="banners" aria-label="Riders"></aside>
    <div class="side">
      <div class="bell loading" role="timer" aria-live="off">${BELL_ICON}<div><b class="count"></b><span class="cap"></span><a class="bids" href="#/check" title="How bids stay hidden"></a></div></div>
      <div class="kazan loading">${KAZAN_ICON}<div><b class="amount"></b><span class="cap"></span></div></div>
    </div>
  </header>
  <main class="stage">
    <div class="world"></div>
    <div class="pouches" aria-live="polite"></div>
    <span class="conn" role="status" hidden>Lost the game server. Retrying.</span>
    <p class="pan-hint" aria-hidden="true">Swipe to see all of the steppe</p>
    <div class="toast" role="status"></div>
    <div class="callout" aria-live="assertive"><b></b><span></span></div>
  </main>
  <nav class="tools" aria-label="Game menu">
    <button class="icon" data-act="howto" aria-label="How to play">?</button>
    <a class="icon" href="#/riders" aria-label="Leaderboard"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/></svg></a>
    <a class="icon" href="#/check" aria-label="Check it yourself"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg></a>
    <button class="icon" data-act="sound"></button>
    ${practice ? '' : '<a class="icon" href="/?practice" aria-label="Practice round"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/></svg></a>'}
  </nav>
  <section class="sheet" hidden aria-live="polite"></section>
  <section class="overlay" role="dialog" aria-modal="true" tabindex="-1" hidden></section>
`;

const $ = <T extends HTMLElement>(sel: string): T => {
  const node = app.querySelector<T>(sel);
  if (!node) throw new Error(`missing ${sel}`);
  return node;
};
const stageEl = $('.stage');
const worldEl = $('.world');
const sheetEl = $('.sheet');
const bellEl = $('.bell');
const kazanEl = $('.kazan');
const bannersEl = $('.banners');
const pouchesEl = $('.pouches');
const bidsEl = $('.bell .bids');
const overlay = $('.overlay');
const toastEl = $('.toast');
const calloutEl = $('.callout');

function soundIcon(): void {
  const btn = $('[data-act="sound"]');
  const muted = local().muted;
  btn.innerHTML = muted ? SOUND_OFF : SOUND_ON;
  btn.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  btn.setAttribute('aria-pressed', String(!muted));
}
soundIcon();

const docked = matchMedia('(min-width: 721px)');

function fitWorld(): void {
  const stage = stageEl.getBoundingClientRect();
  const open = !sheetEl.hidden;
  const right = open && docked.matches ? stage.right - sheetEl.offsetLeft + 12 : 0;
  const bottom = open && !docked.matches ? stage.bottom - sheetEl.offsetTop : 0;
  worldEl.style.right = `${Math.max(0, Math.round(right))}px`;
  worldEl.style.bottom = `${Math.max(0, Math.round(bottom))}px`;
}

const colorOf = (id: string): number => state()?.players.find((p) => p.id === id)?.color ?? (Number(id.slice(1)) || 0);
const board = createBoard((i) => {
  lastPicked = i;
  play('select');
  openSheet(i);
  fitWorld();
  board.select(i);
  updateInvite(state());
});
worldEl.append(board.svg);
initSheet(sheetEl, () => {
  fitWorld();
  board.select(null);
  updateInvite(state());
  if (lastPicked !== null) board.svg.querySelector<SVGGElement>(`.field[data-i="${lastPicked}"]`)?.focus({ preventScroll: true });
});
new ResizeObserver(fitWorld).observe(sheetEl);
window.addEventListener('resize', fitWorld);

let toastTimer = 0;
function toast(html: string): void {
  toastEl.innerHTML = html;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('on'), OUTCOME_MS);
}

let calloutTimer = 0;
function callout(title: string, sub: string, ms = 2600): void {
  const [b, span] = [calloutEl.querySelector('b'), calloutEl.querySelector('span')];
  if (!b || !span) return;
  b.textContent = title;
  span.textContent = sub;
  calloutEl.classList.remove('on');
  void calloutEl.offsetWidth;
  calloutEl.classList.add('on');
  clearTimeout(calloutTimer);
  calloutTimer = window.setTimeout(() => calloutEl.classList.remove('on'), ms);
}

let overlayHtml = '';
let focusBack: HTMLElement | null = null;
function showOverlay(html: string): void {
  if (!overlay.hidden && html === overlayHtml) return;
  const opening = overlay.hidden;
  overlayHtml = html;
  overlay.innerHTML = html;
  overlay.hidden = false;
  overlay.setAttribute('aria-label', overlay.querySelector('h2')?.textContent?.trim() || 'DALA');
  if (opening) {
    focusBack = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    overlay.focus({ preventScroll: true });
  }
  updateInvite(state());
}
function hideOverlay(): void {
  overlayHtml = '';
  overlay.hidden = true;
  overlay.innerHTML = '';
  focusBack?.focus();
  focusBack = null;
  updateInvite(state());
}

const ROUTES: Record<string, (s: PublicState | null) => string> = { '#/check': checkPanel, '#/riders': ridersPanel };
const routeKey = (): string | undefined => Object.keys(ROUTES).find((k) => location.hash.startsWith(k));
const onRoute = (): boolean => routeKey() !== undefined;
function routedPanel(s: PublicState | null): string | null {
  const key = routeKey();
  return key ? (ROUTES[key]?.(s) ?? null) : null;
}

function fillClock(s: PublicState | null): void {
  const el = overlay.querySelector<HTMLElement>('[data-clock]');
  if (el) el.textContent = gameClock(s);
}

function route(): void {
  const panel = routedPanel(state());
  if (panel) {
    showOverlay(panel);
    fillClock(state());
  } else if (!overlay.querySelector('.howto, .final')) hideOverlay();
}
window.addEventListener('hashchange', route);

let finalShown = false;
let revealing = false;
let revealedTurn = -1;
let lastPicked: number | null = null;
let rungFor = -1;
let lastCallFor = 0;
let lastAllIn = false;
let lastSecond = -1;

function myGhosts(s: PublicState): number[] {
  if (!s.game) return [];
  const mine = myTags(s);
  return local()
    .moves.filter((m) => mine.has(m.tag) && m.turn > s.turnsResolved && (s.sealed[m.turn] ?? []).includes(m.tag))
    .map((m) => m.tile);
}

interface Outcome {
  text: string;
  won: boolean;
  lost: boolean;
}

function myOutcome(s: PublicState, turn: number): Outcome | null {
  const h = s.history.find((x) => x.turn === turn);
  const mine = new Set(local().moves.map((m) => m.tag));
  let won = false;
  let lost = false;
  const lines = (h?.moves ?? [])
    .filter((m) => mine.has(m.tag))
    .map((m) => {
      const t = m.tile === null ? undefined : BOARD[m.tile];
      const name = t ? label(t) : 'your region';
      if (!m.counted) return `Your bid for ${esc(name)} did not count.`;
      const held = h?.fights.find((f) => f.tile === m.tile)?.after.owner === m.player;
      won ||= held;
      lost ||= !held;
      return held ? `You hold ${esc(name)}.` : `You were outbid on ${esc(name)}.`;
    });
  return lines.length ? { text: lines.join(' '), won, lost } : null;
}

function captureLine(s: PublicState, turn: number): string {
  const h = s.history.find((x) => x.turn === turn);
  const taken = (h?.fights ?? []).filter((f) => f.winner);
  if (!h || h.moves.length === 0) return `Bell ${turn}. The steppe stayed quiet.`;
  const first = taken[0];
  const who = first ? s.players.find((p) => p.id === first.winner)?.banner : null;
  const t = first ? BOARD[first.tile] : undefined;
  if (!first || !who || !t) return `Bell ${turn}. Every flag held.`;
  return `Bell ${turn}. ${esc(who)} took ${esc(label(t))}${taken.length > 1 ? ` and ${taken.length - 1} more region${taken.length > 2 ? 's' : ''} changed hands` : ''}.`;
}

function updateInvite(s: PublicState | null): void {
  stageEl.classList.toggle('invite', !!s?.seal && !bidThisBell(s) && sheetTile() === null && overlay.hidden === true);
}

function paintAll(s: PublicState): void {
  updateInvite(s);
  board.paint(s.board, colorOf, me(s));
  board.ghosts(myGhosts(s));
  renderKazan(kazanEl, s);
  renderBanners(bannersEl, s);
  renderPouches(pouchesEl, s);
  renderBids(bidsEl, s);
  refreshSheet();
  const routed = routedPanel(s);
  if (routed) {
    const scroll = overlay.scrollTop;
    showOverlay(routed);
    fillClock(s);
    overlay.scrollTop = scroll;
  }
  if (s.game && s.phase === 'over' && s.turnsResolved >= s.game.turns && !finalShown && !onRoute()) {
    finalShown = true;
    if (sheetTile() !== null) closeSheet();
    showOverlay(finalPanel(s));
    play('final');
  }
}

const bellsPassed = (s: PublicState): number => {
  const g = s.game;
  if (!g) return 0;
  let n = 0;
  while (n < g.turns && bellAt(g, n + 1) <= serverNow()) n += 1;
  return n;
};

function boardBefore(s: PublicState, turn: number): PublicTile[] {
  const next = s.board.map((t) => ({ ...t }));
  for (const h of [...s.history].filter((x) => x.turn >= turn).sort((a, b) => b.turn - a.turn)) for (const f of h.fights) next[f.tile] = { ...f.before };
  return next;
}

async function playReveals(): Promise<void> {
  revealing = true;
  for (let s = state(); s && s.turnsResolved > revealedTurn; s = state()) {
    const turn = revealedTurn + 1;
    const snapshot = s;
    const fights = snapshot.history.find((h) => h.turn === turn)?.fights ?? [];
    board.ghosts([]);
    board.paint(boardBefore(snapshot, turn), colorOf, me(snapshot));
    const repaint = window.setTimeout(() => board.paint(boardBefore(snapshot, turn + 1), colorOf, me(snapshot)), 1900);
    await board.reveal(fights, colorOf).catch(() => undefined);
    clearTimeout(repaint);
    revealedTurn = turn;
    const mine = myOutcome(state() ?? snapshot, turn);
    toast(mine?.text ?? captureLine(state() ?? snapshot, turn));
    if (mine?.won) play('win');
    else if (mine?.lost) play('lose');
  }
  revealing = false;
  const latest = state();
  if (latest) paintAll(latest);
}

onState((s, prev) => {
  document.body.classList.remove('booting');
  const newGame = prev?.game?.id !== s.game?.id || prev?.game?.startAtSec !== s.game?.startAtSec;
  if (rungFor < 0 || newGame) rungFor = bellsPassed(s);
  if (revealedTurn < 0 || newGame) revealedTurn = s.turnsResolved;
  if (prev?.phase === 'waiting' && s.phase === 'open' && s.game) callout('Ride!', `${s.game.turns} bells. Most points at the last bell wins.`);
  if (revealing) return;
  if (s.turnsResolved > revealedTurn) void playReveals();
  else paintAll(s);
});
onConnection((ok) => {
  $('.conn').hidden = ok;
});

function watchClock(): void {
  const s = state();
  renderBell(bellEl, s);
  const g = s?.game;
  if (!s || !g) return;
  const left = s.bellAtSec ? Math.ceil(s.bellAtSec - serverNow()) : -1;
  if (left !== lastSecond && left > 0 && left <= 5 && s.phase !== 'waiting') play('tick');
  lastSecond = left;
  const allIn = practice?.allIn() ?? false;
  if (allIn && !lastAllIn) {
    callout('Everyone is in', 'Ringing the bell early');
    play('all-in');
  }
  lastAllIn = allIn;
  const due = bellsPassed(s);
  if (rungFor >= 0 && due > rungFor) {
    rungFor = due;
    callout(`Bell ${due}`, due === g.turns ? 'Final bell. Every hidden bid opens now' : 'Every hidden bid opens now');
    play('bell');
  }
  if (!s.simulated && s.phase === 'last-call' && s.turn !== null && s.turn < g.turns && lastCallFor !== s.turn) {
    lastCallFor = s.turn;
    callout('Last call', `New flags now ride bell ${s.turn + 1}`);
  }
}
setInterval(watchClock, 250);

app.addEventListener('pointerdown', wakeAudio, { once: true });
app.addEventListener('keydown', wakeAudio, { once: true });
app.addEventListener('click', (e) => {
  const target = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (!target) {
    if (e.target === overlay) onRoute() ? (location.hash = '#/') : hideOverlay();
    return;
  }
  const act = target.dataset.act;
  if (act === 'howto') showOverlay(howTo(practiceSettings));
  if (act === 'dismiss') {
    const name = overlay.querySelector<HTMLInputElement>('input[name="start-banner"]');
    saveLocal({ seenHowTo: true, ...(name ? { banner: name.value.trim() } : {}) });
    practice?.begin();
    hideOverlay();
  }
  if (act === 'sound') {
    toggleMute();
    soundIcon();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!overlay.hidden) onRoute() ? (location.hash = '#/') : hideOverlay();
  else if (sheetTile() !== null) closeSheet();
});

document.body.classList.add('booting');
if ((practice || !local().seenHowTo) && !onRoute()) showOverlay(howTo(practiceSettings));
overlay.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.name === 'start-banner') saveLocal({ banner: input.value });
});
route();
requestAnimationFrame(() => {
  worldEl.scrollLeft = (worldEl.scrollWidth - worldEl.clientWidth) / 2;
});
if (practice) {
  setPractice(practice);
  startFeed(practice.tick);
} else {
  startPolling();
}
