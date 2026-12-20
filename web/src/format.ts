import type { PublicState } from '../../src/core/public.js';
import { ZATS_PER_ZEC } from '../../src/core/zip321.js';

const NICE_STEPS = [1, 2, 5];
const NICE_UNIT = 10_000;

export function niceUp(zats: number): number {
  if (!Number.isFinite(zats) || zats <= NICE_UNIT) return NICE_UNIT;
  for (let p = NICE_UNIT; ; p *= 10) for (const n of NICE_STEPS) if (n * p >= zats) return n * p;
}

export function myPlayerIds(s: PublicState, myTags: ReadonlySet<string>): Set<string> {
  return new Set(s.history.flatMap((h) => h.moves).flatMap((m) => (m.player && myTags.has(m.tag) ? [m.player] : [])));
}

export function taz(zats: number, digits = 4): string {
  const v = zats / ZATS_PER_ZEC;
  const fixed = v.toFixed(digits).replace(/\.?0+$/, '');
  return fixed === '' ? '0' : fixed;
}

export function parseTaz(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d{0,4}(\.\d{0,8})?$/.test(s) || s === '' || s === '.') return null;
  const [whole = '0', frac = ''] = s.split('.');
  const zats = Number(whole) * ZATS_PER_ZEC + Number(frac.padEnd(8, '0'));
  return Number.isSafeInteger(zats) && zats > 0 ? zats : null;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, '0')}` : `${mm}:${String(sec).padStart(2, '0')}`;
}

export function localTime(sec: number): string {
  return new Date(sec * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
