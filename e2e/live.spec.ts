import { expect, test } from '@playwright/test';
import { roundAtSec } from '../src/core/game.js';
import type { PublicState } from '../src/core/public.js';
import { encodeUnified } from '../src/core/unified.js';

const address = (fill: number): string => encodeUnified('utest', [{ typecode: 3, data: new Uint8Array(43).fill(fill) }]);

function openGame(): PublicState {
  const now = Math.floor(Date.now() / 1000);
  const start = now - 60;
  const bell = start + 1800;
  return {
    network: 'test', vaultAddress: address(0x11), nowSec: now,
    game: { id: 'e2e', startAtSec: start, turnSeconds: 1800, turns: 4, minBidZats: 100_000 },
    announcedAtSec: start - 600, phase: 'open', turn: 1, bellAtSec: bell,
    seal: { turn: 1, round: roundAtSec(bell), bellAtSec: bell }, sealed: {}, turnsResolved: 0,
    board: Array.from({ length: 37 }, () => ({ owner: null, strength: 0 })),
    players: [], potZats: 0, prizes: [], history: [], payout: null, viewingKey: null, faucet: false, simulated: false,
  };
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/state', (route) => route.fulfill({ json: openGame() }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Ride' }).click();
  await page.locator('.hex[data-i="5"]').dispatchEvent('click');
});

test('should refuse a prize address that is not a Zcash address', async ({ page }) => {
  await page.getByPlaceholder('utest1...').fill('not-an-address');
  await page.getByRole('button', { name: /Place bid/ }).click();
  await expect(page.locator('.sheet .err')).toHaveText(/does not look right/);
});

test('should hand over a wallet payment link with the sealed memo', async ({ page }) => {
  await page.getByPlaceholder('Name your clan').fill('Aru');
  await page.getByPlaceholder('utest1...').fill(address(0x22));
  await page.getByRole('button', { name: /Place bid/ }).click();
  await expect(page.locator('.sheet h2')).toHaveText('Pay to place it', { timeout: 20_000 });
  const href = await page.getByRole('link', { name: 'Open in wallet' }).getAttribute('href');
  expect(href).toMatch(/^zcash:utest1[0-9a-z]+\?amount=0\.001&memo=[A-Za-z0-9_-]+$/);
});

test('should open the check page and close it with Escape', async ({ page }) => {
  await page.keyboard.press('Escape');
  await expect(page.locator('.sheet')).toBeHidden();
  await page.getByRole('link', { name: 'Check it yourself' }).click();
  await expect(page.locator('.check h2')).toHaveText('Check it yourself');
  await page.keyboard.press('Escape');
  await expect(page.locator('.check')).toHaveCount(0);
});

test('should bring the rules back from the help button', async ({ page }) => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.locator('.howto h2')).toHaveText('How to ride');
});
