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
  await page.locator('.field[data-i="5"]').dispatchEvent('click');
});

test('should refuse a prize address that is not a Zcash address', async ({ page }) => {
  await page.getByPlaceholder('utest1...').fill('not-an-address');
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await expect(page.locator('.sheet .err')).toHaveText(/does not look right/);
});

test('should mark an empty prize address in red without a message', async ({ page }) => {
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await expect(page.getByPlaceholder('utest1...')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.sheet .err')).toHaveText('');
  await page.getByPlaceholder('utest1...').fill('u');
  await expect(page.getByPlaceholder('utest1...')).not.toHaveAttribute('aria-invalid', 'true');
});

test('should hand over a wallet payment link with the sealed memo', async ({ page }) => {
  await page.getByPlaceholder('Shown on the map').fill('Aru');
  await page.getByPlaceholder('utest1...').fill(address(0x22));
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await expect(page.locator('.sheet h2')).toHaveText('Pay to place it', { timeout: 20_000 });
  const href = await page.getByRole('link', { name: 'Open in wallet' }).getAttribute('href');
  expect(href).toMatch(/^zcash:utest1[0-9a-z]+\?amount=0\.001&memo=[A-Za-z0-9_-]+$/);
});

test('should show a paid bid turning into a hidden flag with each promise checked', async ({ page }) => {
  await page.getByPlaceholder('utest1...').fill(address(0x22));
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await expect(page.locator('.sheet h2')).toHaveText('Pay to place it', { timeout: 20_000 });
  await expect(page.locator('.sheet')).toContainText('encrypted memo');
  const tag = await page.evaluate(() => Object.values(localStorage).map((v) => { try { return JSON.parse(v); } catch { return null; } }).find((v) => v?.moves)?.moves.at(-1)?.tag);
  await page.unroute('**/api/state');
  await page.route('**/api/state', (route) => route.fulfill({ json: { ...openGame(), sealed: { 1: [tag] } } }));
  await expect(page.locator('.sheet h2')).toHaveText('Your flag is hidden', { timeout: 20_000 });
  const steps = page.locator('.sheet .proof li');
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText('Paid privately');
  await expect(steps.nth(1)).toContainText('Locked until bell 1');
  await expect(steps.nth(2)).toContainText('Anyone can re-check');
  await expect(page.locator('.sheet a[href="#/check"]')).toBeVisible();
});

test('should keep the region I sealed even if I tap another while it seals', async ({ page }) => {
  await page.route(/drand/, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByPlaceholder('utest1...').fill(address(0x22));
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await page.locator('.field[data-i="18"]').dispatchEvent('click');
  await expect(page.locator('.sheet h2')).toHaveText('Pay to place it', { timeout: 20_000 });
  const tile = await page.evaluate(() => Object.values(localStorage).map((v) => { try { return JSON.parse(v); } catch { return null; } }).find((v) => v?.moves)?.moves.at(-1)?.tile);
  expect(tile).toBe(5);
});

test('should name the open panel and move focus into it', async ({ page }) => {
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Check it yourself' }).click();
  await expect(page.getByRole('dialog', { name: 'Check it yourself' })).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement))).toBe(true);
});

test('should sum up the three promises at the top of the check page', async ({ page }) => {
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Check it yourself' }).click();
  const facts = page.locator('.check .facts > li > b');
  await expect(facts).toHaveText(['Every move is a real private payment.', 'Bids stay locked until the bell.', 'Anyone can re-check the result.']);
});

test('should refuse a bid that cannot beat the holder', async ({ page }) => {
  const held = { ...openGame(), board: openGame().board.map((t, i) => (i === 5 ? { owner: 'p0', strength: 300_000 } : t)), players: [{ id: 'p0', banner: 'Kulan', color: 0, points: 2, tiles: 1 }] };
  await page.unroute('**/api/state');
  await page.route('**/api/state', (route) => route.fulfill({ json: held }));
  await page.reload();
  await page.locator('.field[data-i="5"]').dispatchEvent('click');
  await page.getByLabel('Bid amount').fill('0.001');
  await page.getByPlaceholder('utest1...').fill(address(0x22));
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await expect(page.locator('.sheet .err')).toHaveText(/Bid more than 0.003 TAZ/);
});

test('should cap the top bar at four and list every rider in the leaderboard', async ({ page }) => {
  const six = { ...openGame(), players: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, banner: `Rider ${i + 1}`, color: i, points: 6 - i, tiles: 1 })) };
  await page.unroute('**/api/state');
  await page.route('**/api/state', (route) => route.fulfill({ json: six }));
  await page.reload();
  await expect(page.locator('.banners li[data-id]')).toHaveCount(4);
  await page.getByRole('link', { name: 'All 6 riders' }).click();
  await expect(page.locator('.riders li')).toHaveCount(6);
  await page.keyboard.press('Escape');
  await expect(page.locator('.riders')).toHaveCount(0);
});

test('should keep each leaderboard row on tidy lines on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only');
  const four = {
    ...openGame(),
    players: ['Bot Burkit', 'Bot Kulan', 'Aru', 'Bot Saiga'].map((banner, i) => ({ id: `p${i}`, banner, color: i, points: 5 - i, tiles: 4 - i })),
    potZats: 2_000_000,
    prizes: [{ player: 'p0', zats: 1_240_000 }, { player: 'p1', zats: 620_000 }, { player: 'p2', zats: 210_000 }],
  };
  await page.unroute('**/api/state');
  await page.route('**/api/state', (route) => route.fulfill({ json: four }));
  await page.reload();
  await page.getByRole('link', { name: 'Leaderboard' }).click();
  const row = page.locator('.podium li').first();
  const name = await row.locator('.nm').boundingBox();
  const prize = await row.locator('.prize').boundingBox();
  expect(name && name.height).toBeLessThan(30);
  expect(name && prize && Math.abs(name.y - prize.y)).toBeLessThan(12);
});

test('should show when the game ends and what the top three would win now', async ({ page }) => {
  const six = {
    ...openGame(),
    players: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, banner: `Rider ${i + 1}`, color: i, points: 6 - i, tiles: 1 })),
    potZats: 1_000_000,
    prizes: [{ player: 'p0', zats: 600_000 }, { player: 'p1', zats: 300_000 }, { player: 'p2', zats: 100_000 }],
  };
  await page.unroute('**/api/state');
  await page.route('**/api/state', (route) => route.fulfill({ json: six }));
  await page.reload();
  await page.getByRole('link', { name: 'Leaderboard' }).click();
  await expect(page.locator('.riders')).toContainText(/Game ends at .+ \(in \d+[hms]/);
  await expect(page.locator('.riders')).toContainText('60 / 30 / 10');
  await expect(page.locator('.riders li').first()).toContainText('0.006 TAZ');
  await expect(page.locator('.riders li').nth(3)).not.toContainText('TAZ');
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
