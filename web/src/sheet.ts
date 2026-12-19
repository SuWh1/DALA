import QRCode from 'qrcode';
import { BOARD } from '../../src/core/board.js';
import { roundAtSec } from '../../src/core/game.js';
import { encodeMove, newTag } from '../../src/core/memo.js';
import type { PublicState } from '../../src/core/public.js';
import { bellAt } from '../../src/core/schedule.js';
import { cleanBanner, sealMove } from '../../src/core/seal.js';
import { payoutReceiver } from '../../src/core/unified.js';
import { paymentUri, zatsToZec } from '../../src/core/zip321.js';
import { label } from './board-view.js';
import { esc, parseTaz, taz } from './format.js';
import { addMove, local, saveLocal } from './local.js';
import { serverNow, state } from './state.js';
import { randomAddress } from './practice.js';

const STEP_ZATS = 10_000;
const FAUCET_URL = 'https://faucet.testnet.valargroup.dev/';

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
let sealing = false;
let practicePay: ((memo: string, zats: number) => void) | null = null;

export const setPracticePay = (fn: (memo: string, zats: number) => void): void => {
  practicePay = fn;
};
let onClose: () => void = () => undefined;

const roundUp = (z: number): number => Math.ceil(z / STEP_ZATS) * STEP_ZATS;

function needToTake(s: PublicState, i: number): { need: number; mine: boolean } {
  const t = s.board[i];
  const min = s.game?.minBidZats ?? STEP_ZATS;
  const owner = t?.owner ? s.players.find((p) => p.id === t.owner) : undefined;
  const mine = !!owner && owner.banner.toLowerCase() === local().banner.trim().toLowerCase();
  if (!t || !t.owner || mine) return { need: min, mine };
  return { need: Math.max(min, roundUp(t.strength + 1)), mine };
}

export function initSheet(el: HTMLElement, close: () => void): void {
  root = el;
  onClose = close;
  root.addEventListener('click', (e) => void handleClick(e));
  root.addEventListener('input', handleInput);
}

export function openSheet(i: number): void {
  if (pending && pending.tile !== i) pending = null;
  tile = i;
  chosenZats = null;
  root.hidden = false;
  document.body.classList.add('sheet-open');
  render();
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
  if (pending) renderPending();
  else if (!root.contains(document.activeElement)) render();
}

function ownerLine(s: PublicState, i: number): string {
  const t = s.board[i];
  if (!t || !t.owner) return '<p class="who">Unclaimed land</p>';
  const p = s.players.find((x) => x.id === t.owner);
  return `<p class="who"><span class="sw" style="--pc:var(--p${(p?.color ?? 0) % 12})"></span>${esc(p?.banner ?? 'A rider')} holds it · strength ${taz(t.strength)}</p>`;
}

function render(): void {
  const s = state();
  const t = tile === null ? undefined : BOARD[tile];
  if (!s || !t || tile === null) return;
  const { need, mine } = needToTake(s, tile);
  const chips = [...new Set([need, roundUp(need * 2), roundUp(need * 4)])];
  const pick = chosenZats ?? need;
  const me = local();
  const closed = !s.seal;
  root.innerHTML = `
    <button class="x" data-act="close" aria-label="Close">×</button>
    <h2>${esc(label(t))}</h2>
    <p class="pts">${'<i></i>'.repeat(t.points)}<span>${t.points} point${t.points > 1 ? 's' : ''}</span></p>
    ${ownerLine(s, tile)}
    ${
      closed
        ? `<p class="note">${s.game ? 'No more moves this game.' : 'The next game has not been announced yet.'}</p>`
        : `
    <p class="hint">${mine ? 'Yours. Coins you add make it stronger.' : s.board[tile]?.owner ? `Bid more than ${taz(s.board[tile]?.strength ?? 0)} to take it.` : 'The biggest bid at the bell takes it.'}</p>
    <div class="chips" role="radiogroup" aria-label="Bid">
      ${chips.map((z) => `<button class="chip${z === pick ? ' on' : ''}" data-zats="${z}" role="radio" aria-checked="${z === pick}">${taz(z)}</button>`).join('')}
      <label class="chip custom"><input name="custom" inputmode="decimal" placeholder="other" aria-label="Other amount" value="${chips.includes(pick) ? '' : taz(pick)}"/></label>
    </div>
    <label class="field"><span>Your banner</span><input name="banner" maxlength="14" autocomplete="nickname" placeholder="Name your clan" value="${esc(me.banner)}"/></label>
    ${
      s.simulated
        ? '<p class="help">Practice round. No wallet needed, no coins move.</p>'
        : `<label class="field"><span>Prize address</span><input name="address" autocomplete="off" spellcheck="false" placeholder="utest1..." value="${esc(me.address)}"/></label>
    <p class="help">Winnings go here. It is published with the results, so use a fresh one from Zingo. <a href="${FAUCET_URL}" target="_blank" rel="noopener">Need test coins?</a></p>`
    }
    <p class="err" role="alert"></p>
    <button class="btn primary wide" data-act="seal">Seal move · ${taz(pick)} TAZ</button>
    <p class="fine">Sealed until bell ${s.seal?.turn}. Nobody can open it early, not even us.</p>`
    }`;
}

async function renderPending(): Promise<void> {
  const s = state();
  const p = pending;
  if (!s || !p) return;
  const arrived = (s.sealed[p.turn] ?? []).includes(p.tag);
  const missed = !arrived && !s.simulated && s.game !== null && serverNow() >= bellAt(s.game, p.turn);
  if (missed) {
    root.innerHTML = `<button class="x" data-act="close" aria-label="Close">×</button>
      <h2>That bell has rung</h2>
      <p class="hint">If you have not paid yet, do not pay this one. Seal a new move for the next bell.</p>
      <button class="btn primary wide" data-act="close">Back to the steppe</button>`;
    return;
  }
  const t = BOARD[p.tile];
  const wide = matchMedia('(min-width: 720px)').matches;
  const existingQr = root.querySelector('.qr')?.innerHTML ?? '';
  const qr = wide && !arrived && !s.simulated ? existingQr || (await QRCode.toString(p.uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'L' })) : '';
  if (pending !== p) return;
  root.innerHTML = `
    <button class="x" data-act="close" aria-label="Close">×</button>
    <h2>${arrived ? 'Your pouch is in' : 'Send to seal it'}</h2>
    ${
      arrived
        ? `<p class="done">${esc(t ? label(t) : 'Your tile')} · ${taz(p.zats)} TAZ · bell ${p.turn}</p>
           <p class="hint">It stays shut until the bell. Then every pouch opens at once.</p>
           <button class="btn primary wide" data-act="close">Back to the steppe</button>`
        : s.simulated
        ? `<p class="amount-big">${taz(p.zats)} <small>TAZ</small></p>
           <p class="hint">Practice round. In a real game this is where your wallet pays the kazan.</p>
           <button class="btn primary wide" data-act="simpay">Drop the pouch</button>`
        : `<p class="amount-big">${taz(p.zats)} <small>TAZ</small></p>
           <p class="hint">Pay with Zingo or any Zcash wallet. Keep the memo as it is.</p>
           ${qr ? `<div class="qr" aria-label="Payment QR code">${qr}</div>` : ''}
           <a class="btn primary wide" href="${esc(p.uri)}">Open in wallet</a>
           <div class="copies">
             <button class="btn" data-copy="address">Copy address</button>
             <button class="btn" data-copy="amount">Copy amount</button>
             <button class="btn" data-copy="memo">Copy memo</button>
           </div>
           <p class="wait"><span class="dot"></span>Waiting for your pouch. Wallets take a minute or two.</p>`
    }`;
}

function handleInput(e: Event): void {
  const input = e.target as HTMLInputElement;
  if (input.name === 'banner') saveLocal({ banner: input.value });
  if (input.name === 'address') saveLocal({ address: input.value.trim() });
  if (input.name === 'custom') {
    chosenZats = parseTaz(input.value);
    root.querySelectorAll('.chip[data-zats]').forEach((c) => c.classList.remove('on'));
    const btn = root.querySelector<HTMLButtonElement>('[data-act="seal"]');
    if (btn && chosenZats) btn.textContent = `Seal move · ${taz(chosenZats)} TAZ`;
  }
}

function setError(msg: string): void {
  const err = root.querySelector<HTMLElement>('.err');
  if (err) err.textContent = msg;
}

async function handleClick(e: Event): Promise<void> {
  const target = (e.target as Element).closest<HTMLElement>('[data-act],[data-zats],[data-copy]');
  if (!target) return;
  if (target.dataset.zats) {
    chosenZats = Number(target.dataset.zats);
    saveInputs();
    render();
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
  if (act === 'seal') await seal(target as HTMLButtonElement);
  if (act === 'simpay' && pending) {
    target.setAttribute('disabled', '');
    target.textContent = 'Dropping...';
    if (practicePay) return practicePay(pending.memo, pending.zats);
    await fetch('/api/sim/pay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memo: pending.memo, zats: pending.zats }) }).catch(() => undefined);
  }
}

function saveInputs(): { banner: string; address: string } {
  const banner = root.querySelector<HTMLInputElement>('input[name="banner"]')?.value ?? local().banner;
  const address = (root.querySelector<HTMLInputElement>('input[name="address"]')?.value ?? local().address).trim();
  saveLocal({ banner, address });
  return { banner, address };
}

async function seal(btn: HTMLButtonElement): Promise<void> {
  const s = state();
  if (!s?.game || !s.seal || tile === null) return;
  const { banner, address } = saveInputs();
  const zats = chosenZats ?? needToTake(s, tile).need;
  if (!zats || zats < s.game.minBidZats) return setError(`The smallest bid is ${taz(s.game.minBidZats)} TAZ.`);
  const payoutAddress = s.simulated ? randomAddress() : address;
  try {
    payoutReceiver(payoutAddress, s.network);
  } catch {
    return setError('That prize address does not look right. Paste a Unified Address from your wallet.');
  }
  btn.disabled = true;
  btn.textContent = 'Sealing...';
  sealing = true;
  try {
    const turn = s.seal.turn;
    const round = roundAtSec(bellAt(s.game, turn));
    const tag = newTag();
    const sealed = await sealMove({ tile, banner: cleanBanner(banner), payoutAddress }, round, s.network);
    const memo = encodeMove({ turn, tag, sealed });
    pending = { tile, turn, tag, zats, memo, uri: paymentUri(s.vaultAddress, zats, memo) };
    addMove({ gameKey: `${s.game.id}:${s.game.startAtSec}`, turn, tile, zats, tag, atSec: Math.floor(Date.now() / 1000) });
    sealing = false;
    await renderPending();
  } catch (err: unknown) {
    sealing = false;
    btn.disabled = false;
    btn.textContent = 'Seal move';
    setError(err instanceof Error && /fetch/i.test(err.message) ? 'Could not reach the time-lock network. Check your connection.' : 'Sealing failed. Try again.');
  }
}
