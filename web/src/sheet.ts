import QRCode from 'qrcode';
import { BOARD } from '../../src/core/board.js';
import { roundAtSec } from '../../src/core/game.js';
import { encodeMove, newTag } from '../../src/core/memo.js';
import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { cleanBanner, sealMove, type SecretMove } from '../../src/core/seal.js';
import { payoutReceiver } from '../../src/core/unified.js';
import { paymentUri, zatsToZec } from '../../src/core/zip321.js';
import { label, playerColor } from './board-view.js';
import { esc, parseTaz, taz } from './format.js';
import { addMove, local, me, saveLocal } from './local.js';
import { randomAddress, type Practice } from './practice.js';
import { play } from './sound.js';
import { forgetHtml, setHtml } from './hud.js';
import { serverNow, state } from './state.js';

const STEP_ZATS = 10_000;
const MAX_COINS_SHOWN = 3;
const FAUCET_URL = 'https://faucet.testnet.valargroup.dev/';
const PRACTICE_ADDRESS = randomAddress();

interface Pending {
  tile: number;
  turn: number;
  tag: string;
  zats: number;
  uri: string;
  memo: string;
}

let root: HTMLElement;
let tile: number | null = null;
let pending: Pending | null = null;
let chosenZats: number | null = null;
let renaming = false;
let sealing = false;
let practice: Practice | null = null;
let onClose: () => void = () => undefined;

export const setPractice = (p: Practice): void => {
  practice = p;
};

const roundUp = (z: number): number => Math.ceil(z / STEP_ZATS) * STEP_ZATS;
const coinOf = (s: PublicState): number => s.game?.minBidZats ?? STEP_ZATS * 10;

function needToTake(s: PublicState, i: number): { need: number; mine: boolean } {
  const t = s.board[i];
  const min = coinOf(s);
  const mine = !!t?.owner && me(s).has(t.owner);
  if (!t || !t.owner || mine) return { need: min, mine };
  return { need: Math.max(min, roundUp(t.strength + 1)), mine };
}

export function initSheet(el: HTMLElement, close: () => void): void {
  root = el;
  onClose = close;
  root.addEventListener('click', (e) => void handleClick(e));
  root.addEventListener('input', handleInput);
}

const pendingSettled = (): boolean => !!pending && pending.turn <= (state()?.turnsResolved ?? 0);

export function openSheet(i: number): void {
  renaming = false;
  if (pending && (pending.tile !== i || pendingSettled())) pending = null;
  tile = i;
  chosenZats = null;
  forgetHtml(root);
  root.hidden = false;
  document.body.classList.add('sheet-open');
  render();
  root.querySelector<HTMLElement>('.x')?.focus({ preventScroll: true });
}

export function closeSheet(): void {
  root.hidden = true;
  document.body.classList.remove('sheet-open');
  tile = null;
  pending = null;
  onClose();
}

export const sheetTile = (): number | null => (root.hidden ? null : tile);

export function refreshSheet(): void {
  if (root.hidden || tile === null || sealing) return;
  if (pendingSettled()) pending = null;
  const typing = document.activeElement instanceof HTMLInputElement && root.contains(document.activeElement);
  if (pending) void renderPending();
  else if (!typing) render();
}

function ownerLine(s: PublicState, i: number): string {
  const t = s.board[i];
  if (!t || !t.owner) return '<p class="who">Nobody holds it yet</p>';
  const p = s.players.find((x) => x.id === t.owner);
  const who = me(s).has(t.owner) ? 'Your flag flies here' : `${esc(p?.banner ?? 'A rider')} holds it`;
  return `<p class="who"><span class="sw" style="--pc:${playerColor(p?.color ?? 0)}"></span>${who} · strength ${taz(t.strength)}</p>`;
}

function hint(s: PublicState, i: number, mine: boolean): string {
  if (mine) return 'More coins make it safer.';
  const t = s.board[i];
  return t?.owner ? `Bid more than ${taz(t.strength)} TAZ to take it.` : 'The biggest bid at the bell takes it.';
}

const coinCount = (zats: number, coin: number): number => Math.max(1, Math.min(MAX_COINS_SHOWN, Math.round(zats / coin)));

function coinStack(zats: number, coin: number): string {
  return `<span class="stack" aria-hidden="true">${'<i></i>'.repeat(coinCount(zats, coin))}</span>`;
}

function render(): void {
  const s = state();
  const t = tile === null ? undefined : BOARD[tile];
  if (!s || !t || tile === null) return;
  const { need, mine } = needToTake(s, tile);
  const pick = Math.max(chosenZats ?? need, need);
  const coin = coinOf(s);
  const closed = !s.seal;
  setHtml(root, `
    <button class="x" data-act="close" aria-label="Close">×</button>
    <div class="head"><h2>${esc(label(t))}</h2><span class="pts">${t.points} point${t.points > 1 ? 's' : ''}</span></div>
    ${ownerLine(s, tile)}
    ${
      closed
        ? `<p class="note">${s.game ? 'No more moves this game.' : 'The next game has not been announced yet.'}</p>`
        : `
    <p class="hint">${hint(s, tile, mine)}</p>
    <div class="coins">
      ${coinStack(pick, coin)}
      <label class="amount"><input name="amount" inputmode="decimal" aria-label="Bid amount" value="${taz(pick)}"/><span>TAZ</span></label>
      <button class="btn coin minus" data-coin="-1" aria-label="One coin less"${pick - coin < need ? ' disabled' : ''}>−</button>
      <button class="btn coin plus" data-coin="1" aria-label="One coin more">+</button>
    </div>
    <div class="fields">
      ${
        local().banner.trim() && !renaming
          ? `<p class="riding">Riding as <b>${esc(local().banner)}</b> <button class="link" data-act="rename">Change</button></p>`
          : `<label class="field"><span>Your name</span><input name="banner" maxlength="14" autocomplete="nickname" placeholder="Shown on the map" value="${esc(local().banner)}"/></label>`
      }
      ${
        s.simulated
          ? ''
          : `<label class="field"><span>Your Zcash address</span><input name="address" autocomplete="off" spellcheck="false" placeholder="utest1..." value="${esc(local().address)}"/></label>`
      }
    </div>
    ${s.simulated ? '' : `<p class="help">Prizes are sent here. It shows with the results, so use a fresh one from Zingo. <a href="${FAUCET_URL}" target="_blank" rel="noopener">Need test coins?</a></p>`}
    ${practice ? `<p class="purse">You have <b>${taz(practice.purse())} TAZ</b> left for this game.</p>` : ''}
    <p class="err" role="alert"></p>
    <button class="btn go wide" data-act="seal">Plant flag · ${taz(pick)} TAZ</button>
    <p class="fine">${s.simulated ? 'Practice with bots. No coins move. The bell rings early once everyone has moved.' : `Hidden until bell ${s.seal?.turn}. Nobody can open it early, not even us.`}</p>`
    }`);
}

async function renderPending(): Promise<void> {
  const s = state();
  const p = pending;
  if (!s || !p) return;
  const arrived = (s.sealed[p.turn] ?? []).includes(p.tag);
  const missed = !arrived && !s.simulated && s.game !== null && serverNow() >= bellAt(s.game, p.turn);
  if (missed) {
    setHtml(root, `<button class="x" data-act="close" aria-label="Close">×</button>
      <h2>That bell has rung</h2>
      <p class="hint">If you have not paid yet, do not pay this one. Plant a new flag for the next bell.</p>
      <button class="btn go wide" data-act="close">Back to the map</button>`);
    return;
  }
  const t = BOARD[p.tile];
  const wide = matchMedia('(min-width: 721px)').matches;
  const existingQr = root.querySelector('.qr')?.innerHTML ?? '';
  const qr = wide && !arrived && !s.simulated ? existingQr || (await QRCode.toString(p.uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'L' })) : '';
  if (pending !== p) return;
  setHtml(root, `
    <button class="x" data-act="close" aria-label="Close">×</button>
    <h2>${arrived ? 'Your flag is hidden' : s.simulated ? 'Planting your flag' : 'Pay to place it'}</h2>
    ${
      arrived
        ? `<p class="done">${esc(t ? label(t) : 'Your region')} · ${taz(p.zats)} TAZ · bell ${p.turn}</p>
           <ol class="proof">
             <li>${s.simulated ? 'No coins move in practice. In a live game this is a private Zcash payment.' : 'Paid privately. The chain does not show who sent it.'}</li>
             <li>${s.simulated ? `Hidden from the bots until bell ${p.turn}.` : `Locked until bell ${p.turn}. Nobody can open it early, not even us.`}</li>
             <li>At bell ${p.turn} every bid opens and the biggest takes the region. Anyone can re-check it. <a href="#/check">See how</a></li>
           </ol>
           <button class="btn go wide" data-act="close">Back to the map</button>`
        : s.simulated
        ? '<p class="wait"><span class="dot"></span>Practice round, so no coins move.</p>'
        : `<p class="amount-big">${taz(p.zats)} <small>TAZ</small></p>
           <p class="hint">Pay with Zingo or any Zcash wallet. Your bid rides in the encrypted memo, so keep it as it is.</p>
           ${qr ? `<div class="qr" aria-label="Payment QR code">${qr}</div>` : ''}
           <a class="btn go wide" href="${esc(p.uri)}">Open in wallet</a>
           <div class="copies">
             <button class="btn" data-copy="address">Copy address</button>
             <button class="btn" data-copy="amount">Copy amount</button>
             <button class="btn" data-copy="memo">Copy memo</button>
           </div>
           <p class="wait"><span class="dot"></span>Waiting for your payment. Wallets take a minute or two.</p>`
    }`);
}

function showAmount(zats: number | null): void {
  const s = state();
  if (!s || tile === null) return;
  const { need } = needToTake(s, tile);
  const coin = coinOf(s);
  const btn = root.querySelector<HTMLButtonElement>('[data-act="seal"]');
  const minus = root.querySelector<HTMLButtonElement>('[data-coin="-1"]');
  const stack = root.querySelector('.stack');
  if (btn) btn.textContent = zats ? `Plant flag · ${taz(zats)} TAZ` : 'Plant flag';
  if (minus) minus.disabled = !zats || zats - coin < need;
  if (stack && zats && stack.childElementCount !== coinCount(zats, coin)) stack.outerHTML = coinStack(zats, coin);
  forgetHtml(root);
}

function handleInput(e: Event): void {
  const input = e.target as HTMLInputElement;
  input.removeAttribute('aria-invalid');
  if (input.name === 'banner') saveLocal({ banner: input.value });
  if (input.name === 'address') saveLocal({ address: input.value.trim() });
  if (input.name === 'amount') {
    chosenZats = parseTaz(input.value);
    showAmount(chosenZats);
  }
}

function markEmpty(name: string): void {
  setError('');
  const input = root.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  input?.setAttribute('aria-invalid', 'true');
  input?.focus();
}

function setError(msg: string): void {
  const err = root.querySelector<HTMLElement>('.err');
  if (err) err.textContent = msg;
}

function stepCoins(dir: number): void {
  const s = state();
  if (!s || tile === null) return;
  const { need } = needToTake(s, tile);
  const coin = coinOf(s);
  const next = (chosenZats ?? need) + dir * coin;
  if (next < need) return;
  chosenZats = next;
  play(dir > 0 ? 'coin-up' : 'coin-down');
  render();
  root.querySelector<HTMLElement>(`[data-coin="${dir}"]:not(:disabled)`)?.focus();
}

async function handleClick(e: Event): Promise<void> {
  const target = (e.target as Element).closest<HTMLElement>('[data-act],[data-coin],[data-copy]');
  if (!target) return;
  if (target.dataset.coin) {
    stepCoins(Number(target.dataset.coin));
    return;
  }
  if (target.dataset.copy && pending) {
    const s = state();
    const text = target.dataset.copy === 'address' ? (s?.vaultAddress ?? '') : target.dataset.copy === 'amount' ? zatsToZec(pending.zats) : pending.memo;
    await navigator.clipboard.writeText(text).catch(() => undefined);
    const was = target.textContent;
    target.textContent = 'Copied';
    setTimeout(() => (target.textContent = was), 1200);
    return;
  }
  const act = target.dataset.act;
  if (act === 'close') closeSheet();
  if (act === 'rename') {
    renaming = true;
    forgetHtml(root);
    render();
    root.querySelector<HTMLInputElement>('input[name="banner"]')?.focus();
  }
  if (act === 'seal') await seal(target as HTMLButtonElement);
}

async function sendPractice(p: Pending): Promise<void> {
  if (practice) return practice.pay(p.memo, p.zats);
  const res = await fetch('/api/sim/pay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memo: p.memo, zats: p.zats }) }).catch(() => null);
  if (!res?.ok) throw new Error('practice payment failed');
}

function saveInputs(): { banner: string; address: string } {
  const banner = root.querySelector<HTMLInputElement>('input[name="banner"]')?.value ?? local().banner;
  const address = (root.querySelector<HTMLInputElement>('input[name="address"]')?.value ?? local().address).trim();
  saveLocal({ banner, address });
  return { banner, address };
}

const sealFor = (m: SecretMove, round: number, s: PublicState): Promise<Uint8Array> => (practice ? Promise.resolve(practice.seal(m, round)) : sealMove(m, round, s.network));

async function seal(btn: HTMLButtonElement): Promise<void> {
  const s = state();
  const picked = tile;
  if (!s?.game || picked === null) return;
  if (!s.seal) return setError('Bidding is closed for this game.');
  const { banner, address } = saveInputs();
  const typed = root.querySelector<HTMLInputElement>('input[name="amount"]')?.value;
  if (typed !== undefined && parseTaz(typed) === null) return setError('Type an amount like 0.002.');
  const zats = (typed === undefined ? null : parseTaz(typed)) ?? needToTake(s, picked).need;
  if (!zats || zats < s.game.minBidZats) return setError(`The smallest bid is ${taz(s.game.minBidZats)} TAZ.`);
  const { need } = needToTake(s, picked);
  if (zats < need) return setError(`Bid more than ${taz(s.board[picked]?.strength ?? 0)} TAZ to take it.`);
  if (practice && zats > practice.purse()) return setError(`You have ${taz(practice.purse())} TAZ left for this game.`);
  if (!s.simulated && !address.trim()) return markEmpty('address');
  const payoutAddress = s.simulated ? PRACTICE_ADDRESS : address.trim();
  try {
    payoutReceiver(payoutAddress, s.network);
  } catch {
    return setError('That address does not look right. Copy it from your wallet.');
  }
  btn.disabled = true;
  btn.textContent = 'Hiding your bid...';
  sealing = true;
  try {
    const turn = s.seal.turn;
    const round = roundAtSec(bellAt(s.game, turn));
    const tag = newTag();
    const name = cleanBanner(banner.trim() || (s.simulated ? 'You' : saveLocal({ banner: `Rider ${tag}` }).banner));
    const sealed = await sealFor({ tile: picked, banner: name, payoutAddress }, round, s);

    const memo = encodeMove({ turn, tag, sealed });
    const next: Pending = { tile: picked, turn, tag, zats, memo, uri: paymentUri(s.vaultAddress, zats, memo) };
    if (s.simulated) await sendPractice(next);
    pending = next;
    addMove({ gameKey: `${s.game.id}:${s.game.startAtSec}`, turn, tile: picked, zats, tag, atSec: Math.floor(Date.now() / 1000) });
    play('plant');
    sealing = false;
    await renderPending();
  } catch (err: unknown) {
    sealing = false;
    btn.disabled = false;
    btn.textContent = 'Plant flag';
    setError(err instanceof Error && /fetch/i.test(err.message) ? 'Could not reach the time-lock network. Check your connection.' : 'Sealing failed. Try again.');
  }
}
