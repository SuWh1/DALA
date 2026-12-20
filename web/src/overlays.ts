import { BOARD } from '../../src/core/board.js';
import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { duration, esc, every, localTime, ordinal, taz } from './format.js';
import { local, me } from './local.js';
import { serverNow } from './state.js';
import { LEVELS, type Level } from '../../src/referee/bot-brain.js';

export interface PracticeSettings {
  bots: number;
  level: Level;
  bell: number;
}

import { HIDDEN_FLAG, flagArt } from './props.js';
import { label, playerColor } from './board-view.js';

export const practiceHref = (): string => (new URLSearchParams(location.search).has('practice') ? location.search : '/?practice');

const REPO = 'https://github.com/SuWh1/DALA';
const PLACE = ['1st', '2nd', '3rd'];
const pts = (n: number): string => `${n} pt${n === 1 ? '' : 's'}`;

function myPlace(s: PublicState): string {
  const mine = me(s);
  const at = s.players.findIndex((p) => mine.has(p.id));
  if (at < 3) return '';
  const p = s.players[at];
  return p ? `<p class="my-place">You finished ${ordinal(at + 1)} with ${p.points} point${p.points === 1 ? '' : 's'}.</p>` : '';
}

const ART = {
  seal: `<svg viewBox="-18 -50 60 54" aria-hidden="true"><g transform="scale(1.3)">${HIDDEN_FLAG}</g></svg>`,
  bell: '<svg viewBox="-60 -50 120 100" aria-hidden="true"><g class="a-bell" transform="scale(3.2) translate(-12,-12)"><path d="M12 3c-3.3 0-6 2.7-6 6v4l-2 3h16l-2-3V9c0-3.3-2.7-6-6-6z"/><path d="M10 18a2 2 0 0 0 4 0"/></g><path class="a-wave" d="M-48 -20 q-8 20 0 40 M48 -20 q8 20 0 40 M-40 -12 q-5 12 0 24 M40 -12 q5 12 0 24"/></svg>',
  take: `<svg viewBox="-7.4 -56 60 54" aria-hidden="true"><g transform="scale(1.3)">${flagArt('var(--p2)', false)}</g></svg>`,
};

const settingsHref = (p: PracticeSettings, change: Partial<PracticeSettings>): string => {
  const n = { ...p, ...change };
  return `/?practice&bots=${n.bots}&level=${n.level}&bell=${n.bell}`;
};
const choice = (p: PracticeSettings, change: Partial<PracticeSettings>, text: string, name: string, on: boolean): string =>
  `<a class="chip" href="${settingsHref(p, change)}" aria-label="${name}"${on ? ' aria-current="true"' : ''}>${text}</a>`;

function practiceSettings(p: PracticeSettings): string {
  return `<div class="settings">
    <div class="set"><span>Bots</span>${[2, 4, 6, 8].map((n) => choice(p, { bots: n }, String(n), `${n} bots`, p.bots === n)).join('')}</div>
    <div class="set"><span>Level</span>${LEVELS.map((l) => { const word = l[0]?.toUpperCase() + l.slice(1); return choice(p, { level: l }, word, word, p.level === l); }).join('')}</div>
    <div class="set"><span>Bell</span>${[20, 40, 60].map((b) => choice(p, { bell: b }, `${b}s`, `${b} second bells`, p.bell === b)).join('')}</div>
  </div>`;
}

export function howTo(practice: PracticeSettings | null): string {
  return `<div class="panel howto">
    <h2>How to ride</h2>
    <ol class="steps">
      <li>${ART.seal}<h3>Pick a region</h3><p>Bid in secret.</p></li>
      <li>${ART.bell}<h3>The bell rings</h3><p>All bids open at once.</p></li>
      <li>${ART.take}<h3>Biggest bid wins</h3><p>Most land takes the pot.</p></li>
    </ol>
    ${practice ? practiceSettings(practice) : ''}
    <label class="field start-name"><span>Your name</span><input name="start-banner" maxlength="14" autocomplete="nickname" placeholder="Shown on the map" value="${esc(local().banner)}"/></label>
    <div class="row center"><button class="btn primary" data-act="dismiss">Ride</button>${practice ? '' : '<a class="btn" href="/?practice">Practice round first</a>'}</div>
  </div>`;
}

export function gameClock(s: PublicState | null): string {
  const g = s?.game;
  if (!g) return '';
  const end = bellAt(g, g.turns);
  const left = end - serverNow();
  const length = `${g.turns} bells, one every ${every(g.turnSeconds)}.`;
  return left > 0 ? `Game ends at ${localTime(end)} (in ${duration(left)}). ${length}` : `The game is over. ${length}`;
}

export function ridersPanel(s: PublicState | null): string {
  const players = s?.players ?? [];
  const mine = s ? me(s) : new Set<string>();
  const prizes = s?.payout?.prizes ?? s?.prizes ?? [];
  return `<div class="panel riders">
    <a class="x" href="#/" aria-label="Close">×</a>
    <h2>Riders</h2>
    <p class="clock" data-clock></p>
    <p class="hint">Most points at the last bell wins. The top three split the pot 60 / 30 / 10.</p>
    ${
      players.length === 0
        ? '<p class="hint">No flags yet. Be the first.</p>'
        : `<ol class="podium">${players
            .map((p, i) => {
              const prize = prizes.find((z) => z.player === p.id)?.zats;
              return `<li${mine.has(p.id) ? ' class="me"' : ''}><span class="place">${ordinal(i + 1)}</span><span class="sw" style="--pc:${playerColor(p.color)}"></span><span class="nm">${esc(p.banner)}</span><span class="pt">${pts(p.points)} · ${p.tiles} region${p.tiles === 1 ? '' : 's'}</span><span class="prize">${prize ? `${taz(prize)} TAZ` : ''}</span></li>`;
            })
            .join('')}</ol>`
    }
  </div>`;
}

export function finalPanel(s: PublicState): string {
  const podium = s.players.slice(0, 3);
  const prizes = s.payout?.prizes ?? s.prizes;
  return `<div class="panel final">
    <h2>The steppe is decided</h2>
    ${
      podium.length === 0
        ? '<p class="hint">Nobody planted a flag this game.</p>'
        : `<ol class="podium">${podium
            .map(
              (p, i) => `<li${me(s).has(p.id) ? ' class="me"' : ''}><span class="place">${PLACE[i]}</span><span class="sw" style="--pc:${playerColor(p.color)}"></span><span class="nm">${esc(p.banner)}</span><span class="pt">${pts(p.points)}</span><span class="prize">${taz(prizes.find((z) => z.player === p.id)?.zats ?? 0)} TAZ</span></li>`,
            )
            .join('')}</ol>`
    }
    ${myPlace(s)}
    <p class="hint">${s.simulated ? 'Practice round. No coins moved.' : s.payout ? 'Prizes are on their way to the winners, privately.' : 'Sending prizes...'}</p>
    <div class="row">${s.simulated ? `<a class="btn" href="${practiceHref()}">Play again</a>` : '<a class="btn" href="#/check">Check it yourself</a><a class="btn" href="/?practice">Practice round</a>'}<button class="btn primary" data-act="dismiss">See the map</button></div>
  </div>`;
}

function turnTable(s: PublicState): string {
  if (s.history.length === 0) return '<p class="hint">No bell has rung yet.</p>';
  const name = (id: string | null): string => (id ? esc(s.players.find((p) => p.id === id)?.banner ?? id) : '');
  return s.history
    .slice()
    .reverse()
    .map(
      (h) => `<details${h.turn === s.turnsResolved ? ' open' : ''}><summary>Bell ${h.turn}${s.game ? ` · ${localTime(bellAt(s.game, h.turn))}` : ''} · ${h.moves.length} bid${h.moves.length === 1 ? '' : 's'}</summary>
        <table><thead><tr><th>Bid tag</th><th>Coins</th><th>Tile</th><th>Rider</th><th></th></tr></thead><tbody>${h.moves
          .map((m) => {
            const t = m.tile === null ? undefined : BOARD[m.tile];
            return `<tr><td class="mono">${esc(m.tag)}</td><td>${taz(m.bidZats)}</td><td>${t ? esc(label(t)) : '?'}</td><td>${name(m.player)}</td><td>${m.counted ? 'counted' : 'not counted'}</td></tr>`;
          })
          .join('')}</tbody></table></details>`,
    )
    .join('');
}

export function checkPanel(s: PublicState | null): string {
  const g = s?.game;
  return `<div class="panel check">
    <a class="x" href="#/" aria-label="Close">×</a>
    <h2>Check it yourself</h2>
    ${s?.simulated ? '<p class="note">This is a practice round inside your browser against bots. Practice moves are not time-locked, so the bell can ring early once everyone has moved. No coins move and nothing touches the chain. Live games use the real drand time-lock described below.</p>' : ''}
    <p class="lede">DALA keeps moves hidden with cryptography, not with promises. Here is everything you need to verify a game.</p>
    <ol class="facts">
      <li><b>Every move is a real private payment.</b> Each bid is a shielded Zcash payment to the kazan address below, carrying a 512-byte encrypted memo. The chain never shows who sent it.</li>
      <li><b>Bids stay locked until the bell.</b> The region, name and prize address in the memo are encrypted to the drand quicknet round of the coming bell (tlock, BLS12-381 IBE). Nobody can open them before that round is published, the referee included. A bid counts only if it was mined before its bell and paid at least the minimum.</li>
      <li><b>Anyone can re-check the result.</b> Every bid is listed below once its bell rings. When the last bell rings, the kazan publishes its viewing key: load it into any wallet or run the verifier to rebuild every bell and every prize.</li>
    </ol>
    <h3>Kazan</h3>
    <p class="mono wrap">${esc(s?.vaultAddress ?? 'loading')}</p>
    ${g ? `<h3>Rules on chain</h3><p class="mono wrap">DALAG|${esc(g.id)}|${g.startAtSec}|${g.turnSeconds}|${g.turns}|${g.minBidZats}</p><p class="hint">Game ${esc(g.id)}: ${g.turns} bells, one every ${every(g.turnSeconds)}, minimum bid ${taz(g.minBidZats)} TAZ. Posted by the kazan to itself, so the viewing key shows it too.</p>` : ''}
    <h3>Viewing key</h3>
    ${s?.viewingKey ? `<p class="mono wrap">${esc(s.viewingKey.ufvk)}</p><p class="hint">Birthday ${s.viewingKey.birthday}. Verify with:</p><pre>npm run verify -- ${esc(s.viewingKey.ufvk.slice(0, 18))}... ${s.viewingKey.birthday}</pre>` : '<p class="hint">Published here the moment the last bell is settled.</p>'}
    ${s?.payout?.txids.length ? `<h3>Prize payment</h3>${s.payout.txids.map((t) => `<p class="mono wrap">${esc(t)}</p>`).join('')}` : ''}
    <h3>Every bid</h3>
    ${s ? turnTable(s) : ''}
    <p class="hint">Source, rules and the verifier: <a href="${REPO}" target="_blank" rel="noopener">${REPO.replace('https://', '')}</a></p>
  </div>`;
}
