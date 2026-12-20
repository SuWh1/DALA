import type { PublicState } from '../../src/core/public.js';
import { ZATS_PER_ZEC } from '../../src/core/zip321.js';

export function myPlayerIds(s: PublicState, myTags: ReadonlySet<string>): Set<string> {
  return new Set(s.history.flatMap((h) => h.moves).flatMap((m) => (m.player && myTags.has(m.tag) ? [m.player] : [])));
}

export function barPlayers<T extends { id: string }>(ranked: readonly T[], mine: ReadonlySet<string>, max: number): T[] {
  return [...ranked.filter((p) => mine.has(p.id)), ...ranked.filter((p) => !mine.has(p.id))].slice(0, max);
}

export function duration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m`;
  return `${s}s`;
}

export function every(seconds: number): string {
  const unit = seconds % 60 === 0 ? { n: seconds / 60, word: 'minute' } : { n: seconds, word: 'second' };
  return `${unit.n} ${unit.word}${unit.n === 1 ? '' : 's'}`;
}

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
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
