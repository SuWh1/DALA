import { BOARD } from '../../src/core/board.js';
import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { esc, localTime, taz } from './format.js';
import { label } from './board-view.js';
import { me } from './local.js';

const REPO = 'https://github.com/SuWh1/DALA';
const PLACE = ['1st', '2nd', '3rd'];
const ordinal = (n: number): string => PLACE[n - 1] ?? `${n}th`;

function myPlace(s: PublicState): string {
  const mine = me(s);
  const at = s.players.findIndex((p) => mine.has(p.id));
  if (at < 3) return '';
  const p = s.players[at];
  return p ? `<p class="my-place">You finished ${ordinal(at + 1)} with ${p.points} point${p.points === 1 ? '' : 's'}.</p>` : '';
}

const ART = {
  seal: '<svg viewBox="-60 -50 120 100" aria-hidden="true"><polygon class="a-hex" points="0,-40 34.6,-20 34.6,20 0,40 -34.6,20 -34.6,-20"/><g class="a-pouch" transform="translate(0,4) scale(2.2)"><path class="pouch-body" d="M-7 -1 C-9 6 -5 9 0 9 C5 9 9 6 7 -1 C5 -4 -5 -4 -7 -1 Z"/><path class="pouch-tie" d="M-4 -3 Q0 -6 4 -3 M0 -4.6 L-2.6 -9 M0 -4.6 L2.6 -9"/></g></svg>',
  bell: '<svg viewBox="-60 -50 120 100" aria-hidden="true"><g class="a-bell" transform="scale(3.2) translate(-12,-12)"><path d="M12 3c-3.3 0-6 2.7-6 6v4l-2 3h16l-2-3V9c0-3.3-2.7-6-6-6z"/><path d="M10 18a2 2 0 0 0 4 0"/></g><path class="a-wave" d="M-48 -20 q-8 20 0 40 M48 -20 q8 20 0 40 M-40 -12 q-5 12 0 24 M40 -12 q5 12 0 24"/></svg>',
  take: '<svg viewBox="-60 -50 120 100" aria-hidden="true"><polygon class="a-hex a-owned" points="0,-40 34.6,-20 34.6,20 0,40 -34.6,20 -34.6,-20"/><polygon class="a-stitch" points="0,-31 26.8,-15.5 26.8,15.5 0,31 -26.8,15.5 -26.8,-15.5"/><path class="a-flag" d="M-6 14 V-18 M-6 -18 L14 -11 L-6 -4"/></svg>',
};

export function howTo(): string {
  return `<div class="panel howto">
    <h2>How to ride</h2>
    <ol class="steps">
      <li>${ART.seal}<h3>Pick a tile. Bid in secret.</h3><p>Bids are TAZ, free Zcash test coins. Nobody can see your move.</p></li>
      <li>${ART.bell}<h3>The bell rings.</h3><p>Every bid opens at the same moment. Not even the referee peeks early.</p></li>
      <li>${ART.take}<h3>Biggest bid takes it.</h3><p>Bid more than a tile's strength to take it. Most points at the last bell wins the pot.</p></li>
    </ol>
    <div class="row center"><button class="btn primary" data-act="dismiss">Ride</button><a class="btn" href="/?practice">Practice round first</a></div>
  </div>`;
}

export function finalPanel(s: PublicState): string {
  const podium = s.players.slice(0, 3);
  const prizes = s.payout?.prizes ?? s.prizes;
  return `<div class="panel final">
    <h2>The steppe is decided</h2>
    ${
      podium.length === 0
        ? '<p class="hint">Nobody planted a banner this game.</p>'
        : `<ol class="podium">${podium
            .map(
              (p, i) => `<li${me(s).has(p.id) ? ' class="me"' : ''}><span class="place">${PLACE[i]}</span><span class="sw" style="--pc:var(--p${p.color % 12})"></span><span class="nm">${esc(p.banner)}</span><span class="pt">${p.points} pts</span><span class="prize">${taz(prizes.find((z) => z.player === p.id)?.zats ?? 0)} TAZ</span></li>`,
            )
            .join('')}</ol>`
    }
    ${myPlace(s)}
    <p class="hint">${s.simulated ? 'Practice round. No coins moved.' : s.payout ? 'Prizes are on their way to the winners, privately.' : 'Sending prizes...'}</p>
    <div class="row">${s.simulated ? '<a class="btn" href="/?practice">Play again</a>' : '<a class="btn" href="#/check">Check it yourself</a><a class="btn" href="/?practice">Practice round</a>'}<button class="btn primary" data-act="dismiss">See the map</button></div>
  </div>`;
}

function turnTable(s: PublicState): string {
  if (s.history.length === 0) return '<p class="hint">No bell has rung yet.</p>';
  const name = (id: string | null): string => (id ? esc(s.players.find((p) => p.id === id)?.banner ?? id) : '');
  return s.history
    .slice()
    .reverse()
    .map(
      (h) => `<details${h.turn === s.turnsResolved ? ' open' : ''}><summary>Bell ${h.turn}${s.game ? ` · ${localTime(bellAt(s.game, h.turn))}` : ''} · ${h.moves.length} pouch${h.moves.length === 1 ? '' : 'es'}</summary>
        <table><thead><tr><th>Pouch</th><th>Coins</th><th>Tile</th><th>Rider</th><th></th></tr></thead><tbody>${h.moves
          .map((m) => {
            const t = m.tile === null ? undefined : BOARD[m.tile];
            return `<tr><td class="mono">${m.tag}</td><td>${taz(m.bidZats)}</td><td>${t ? esc(label(t)) : '?'}</td><td>${name(m.player)}</td><td>${m.counted ? 'counted' : 'not counted'}</td></tr>`;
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
    ${s?.simulated ? '<p class="note">This is a practice round inside your browser. Moves are sealed with the real drand time-lock, but no coins move and nothing touches the chain.</p>' : ''}
    <p class="lede">DALA keeps moves hidden with cryptography, not with promises. Here is everything you need to verify a game.</p>
    <ol class="facts">
      <li><b>Moves are shielded Zcash payments.</b> Each move sends coins to the kazan address below with a 512-byte encrypted memo. The chain never shows who sent it.</li>
      <li><b>Each memo is time-locked.</b> The tile, banner and prize address are encrypted to the drand quicknet round of the coming bell (tlock, BLS12-381 IBE). Nobody can open it before that round is published, including the referee.</li>
      <li><b>Only on-time pouches count.</b> A move counts if it was mined before its bell, was sealed to that bell's round, and paid at least the minimum bid.</li>
      <li><b>Anyone can replay the game.</b> When the last bell rings, the kazan publishes its viewing key. Load it into any wallet or run the verifier to rebuild every bell and every prize.</li>
    </ol>
    <h3>Kazan</h3>
    <p class="mono wrap">${esc(s?.vaultAddress ?? 'loading')}</p>
    ${g ? `<h3>Rules on chain</h3><p class="mono wrap">DALAG|${esc(g.id)}|${g.startAtSec}|${g.turnSeconds}|${g.turns}|${g.minBidZats}</p><p class="hint">Game ${esc(g.id)}: ${g.turns} bells, one every ${Math.round(g.turnSeconds / 60)} minutes, minimum bid ${taz(g.minBidZats)} TAZ. Posted by the kazan to itself, so the viewing key shows it too.</p>` : ''}
    <h3>Viewing key</h3>
    ${s?.viewingKey ? `<p class="mono wrap">${esc(s.viewingKey.ufvk)}</p><p class="hint">Birthday ${s.viewingKey.birthday}. Verify with:</p><pre>npm run verify -- ${esc(s.viewingKey.ufvk.slice(0, 18))}... ${s.viewingKey.birthday}</pre>` : '<p class="hint">Published here the moment the last bell is settled.</p>'}
    ${s?.payout?.txids.length ? `<h3>Prize payment</h3>${s.payout.txids.map((t) => `<p class="mono wrap">${esc(t)}</p>`).join('')}` : ''}
    <h3>Every pouch</h3>
    ${s ? turnTable(s) : ''}
    <p class="hint">Source, rules and the verifier: <a href="${REPO}" target="_blank" rel="noopener">${REPO.replace('https://', '')}</a></p>
  </div>`;
}
