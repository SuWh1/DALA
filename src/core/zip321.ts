import { toBase64Url, utf8 } from './bytes.js';

export const ZATS_PER_ZEC = 100_000_000;

export function zatsToZec(zats: number): string {
  if (!Number.isSafeInteger(zats) || zats < 0) throw new Error('bad amount');
  const whole = Math.floor(zats / ZATS_PER_ZEC);
  const frac = String(zats % ZATS_PER_ZEC).padStart(8, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/** ZIP-321 single-recipient payment request; the memo is base64url without padding. */
export function paymentUri(address: string, amountZats: number, memo: string): string {
  const params = new URLSearchParams({ amount: zatsToZec(amountZats) });
  return `zcash:${address}?${params.toString()}&memo=${toBase64Url(utf8(memo))}`;
}
