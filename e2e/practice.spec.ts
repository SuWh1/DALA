import { expect, test, type Page } from '@playwright/test';
import { KZ_CELLS } from '../web/src/kz-map.js';

const PRACTICE = '/?practice&bell=12';

async function start(page: Page, url = PRACTICE): Promise<void> {
  await page.goto(url);
  await page.getByRole('button', { name: 'Ride' }).click();
}

async function openTile(page: Page, tile: number): Promise<void> {
  await page.locator(`.field[data-i="${tile}"]`).dispatchEvent('click');
  await expect(page.locator('.sheet')).toBeVisible();
}

async function bid(page: Page, tile: number, coins = 0): Promise<void> {
  await openTile(page, tile);
  for (let k = 0; k < coins; k += 1) await page.getByRole('button', { name: 'One coin more' }).click();
  await page.getByRole('button', { name: /Plant flag/ }).click();
  await expect(page.locator('.sheet h2')).toHaveText(/Your flag is hidden/i, { timeout: 20_000 });
}

async function waitForBell(page: Page, resolved: number): Promise<void> {
  await expect(page.locator('.bell .cap')).toHaveText(new RegExp(`until bell ${resolved + 1} of|holds the steppe`), { timeout: 40_000 });
}

test.describe('practice round', () => {
  test('should ask for a first click with a prompt and a moving board', async ({ page }) => {
    await start(page);
    await expect(page.locator('.pouches .cta')).toHaveText(/region to plant your flag/);
    await expect(page.locator('.stage')).toHaveClass(/invite/);
  });

  test('should start from the how-to with one button and no practice link', async ({ page }) => {
    await page.goto(PRACTICE);
    const how = page.locator('.howto');
    await expect(how.getByRole('button', { name: 'Ride' })).toBeVisible();
    await expect(how.getByRole('link', { name: /Practice round/ })).toHaveCount(0);
  });

  test('should show at most three coins however big the bid', async ({ page }) => {
    await start(page);
    await openTile(page, 0);
    for (let k = 0; k < 5; k += 1) await page.getByRole('button', { name: 'One coin more' }).click();
    await expect(page.getByLabel('Bid amount')).toHaveValue('0.006');
    await expect(page.locator('.sheet .stack i')).toHaveCount(3);
  });

  test('should keep the check panel still while the game ticks', async ({ page }) => {
    await start(page);
    await page.getByRole('link', { name: 'Check it yourself' }).click();
    await expect(page.locator('.panel.check')).toContainText('one every 12 seconds');
    const panel = await page.locator('.panel.check').elementHandle();
    await page.waitForTimeout(2500);
    expect(await panel?.evaluate((n) => n.isConnected)).toBe(true);
  });

  test('should say in words how many hidden bids wait for the bell', async ({ page }) => {
    await start(page);
    await bid(page, 0);
    await expect(page.locator('.bell .bids')).toHaveText(/\d+ hidden bids?$/);
    await expect(page.locator('.banners .empty')).toHaveText('No land taken yet. Bids open at the bell.');
    await expect(page.locator('.bell .bids .hidden-flag')).toHaveCount(1);
  });

  test('should say a practice flag stands in for a private payment', async ({ page }) => {
    await start(page);
    await bid(page, 0);
    const steps = page.locator('.sheet .proof li');
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText('No coins move in practice');
  });

  test('should link the hidden bids to how they stay hidden', async ({ page }) => {
    await start(page);
    await bid(page, 0);
    await expect(page.locator('.bell a.bids')).toHaveAttribute('href', '#/check');
  });

  test('should ask my name once on the start screen and show my place on my chip', async ({ page }) => {
    await page.goto(PRACTICE);
    await page.getByLabel('Your name').fill('Aru');
    await page.getByRole('button', { name: 'Ride' }).click();
    await openTile(page, 0);
    await expect(page.locator('.sheet')).toContainText('Riding as Aru');
    await expect(page.locator('.sheet input[name="banner"]')).toHaveCount(0);
    await page.getByRole('button', { name: /Plant flag/ }).click();
    await waitForBell(page, 1);
    await expect(page.locator('.banners li.me')).toContainText('Aru');
    await expect(page.locator('.banners li.me .rank')).toHaveText(/^\d+(st|nd|rd|th)$/);
  });

  test('should set bots, level and bell length on the practice start screen', async ({ page }) => {
    await page.goto(PRACTICE);
    await page.locator('.howto').getByRole('link', { name: '6 bots' }).click();
    await expect(page).toHaveURL(/bots=6/);
    await page.locator('.howto').getByRole('link', { name: 'Hard' }).click();
    await expect(page).toHaveURL(/bots=6.*level=hard|level=hard.*bots=6/);
    await expect(page.locator('.howto').getByRole('link', { name: 'Hard' })).toHaveAttribute('aria-current', 'true');
  });

  test('should refuse a practice bid bigger than my purse', async ({ page }) => {
    await start(page);
    await openTile(page, 0);
    await expect(page.locator('.sheet .purse')).toHaveText(/0\.02 TAZ left/);
    await page.getByLabel('Bid amount').fill('0.05');
    await page.getByRole('button', { name: /Plant flag/ }).click();
    await expect(page.locator('.sheet .err')).toHaveText(/You have 0\.02 TAZ left/);
  });

  test('should show the next step at the top of the map, away from the toolbar', async ({ page }) => {
    await start(page);
    const cta = page.locator('.stage .pouches .cta');
    await expect(cta).toHaveText(/region to plant your flag/);
    const box = await cta.boundingBox();
    const tools = await page.locator('.tools').boundingBox();
    expect(box && tools && box.y + box.height < tools.y - 100).toBe(true);
  });

  test('should lift the picked region and light up its side', async ({ page }) => {
    await start(page);
    await openTile(page, 18);
    await expect(page.locator('.lift[data-i="18"]')).toHaveCount(1);
    expect(await page.locator('.lift[data-i="18"] .side').count()).toBeGreaterThan(0);
    const lifted = await page.locator('.lift[data-i="18"]').elementHandle();
    await page.waitForTimeout(2500);
    expect(await lifted?.evaluate((n) => n.isConnected)).toBe(true);
  });

  test('should add a coin with plus and stop at the smallest bid with minus', async ({ page }) => {
    await start(page);
    await openTile(page, 0);
    const amount = page.getByLabel('Bid amount');
    await expect(amount).toHaveValue('0.001');
    await page.getByRole('button', { name: 'One coin more' }).click();
    await expect(amount).toHaveValue('0.002');
    await page.getByRole('button', { name: 'One coin less' }).click();
    await expect(amount).toHaveValue('0.001');
    await expect(page.getByRole('button', { name: 'One coin less' })).toBeDisabled();
  });

  test('should refuse a bid below the minimum', async ({ page }) => {
    await start(page);
    await openTile(page, 0);
    await page.getByLabel('Bid amount').fill('0.0001');
    await page.getByRole('button', { name: /Plant flag/ }).click();
    await expect(page.locator('.sheet .err')).toHaveText(/smallest bid is 0.001/);
  });

  test('should ring the bell early once everyone has planted', async ({ page }) => {
    await start(page, '/?practice&bell=60');
    await bid(page, 18, 2);
    await expect(page.locator('.callout')).toHaveText(/Everyone is in/, { timeout: 15_000 });
    await expect(page.locator('.callout')).toHaveText(/Bell 1/, { timeout: 15_000 });
    await expect(page.locator('.bell .cap')).toHaveText(/until bell 2 of 6/, { timeout: 20_000 });
  });

  test('should show every bid of mine as one player called You', async ({ page }) => {
    await start(page);
    await bid(page, 0, 4);
    await waitForBell(page, 1);
    await page.locator('.sheet [data-act="close"]').first().click();
    await bid(page, 36, 4);
    await waitForBell(page, 2);
    await expect(page.locator('.banners li.me')).toHaveCount(1);
    await expect(page.locator('.banners li.me .nm')).toHaveText(/^You/);
  });

  test('should call a region I hold mine', async ({ page }) => {
    await start(page);
    await bid(page, 0, 4);
    await waitForBell(page, 1);
    await expect(page.locator('.toast')).toHaveText(/You hold/, { timeout: 10_000 });
    await openTile(page, 0);
    await expect(page.locator('.sheet .who')).toHaveText(/Your flag flies here/);
    await expect(page.locator('.sheet .hint')).toHaveText(/More coins make it safer/);
  });

  test('should remember that I turned the sound off', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Sound on' }).click();
    await expect(page.getByRole('button', { name: 'Sound off' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sound off' })).toBeVisible();
  });

  test('should end with a podium and a way to play again', async ({ page }) => {
    await start(page);
    await bid(page, 0, 4);
    await expect(page.locator('.final')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('.final')).toContainText('You');
    await expect(page.locator('.final').getByRole('link', { name: 'Play again' })).toHaveAttribute('href', /^\/?\?practice/);
    await page.getByRole('button', { name: 'See the map' }).click();
    await expect(page.getByRole('link', { name: 'Play again' })).toBeVisible();
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone only');

  test('should fit the screen without sideways page scroll', async ({ page }) => {
    await start(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('should show every banner name in full', async ({ page }) => {
    await start(page);
    await bid(page, 0, 4);
    await waitForBell(page, 1);
    await page.locator('.sheet [data-act="close"]').first().click();
    for (const name of await page.locator('.banners li .nm').all()) {
      const clipped = await name.evaluate((n) => n.scrollWidth > n.clientWidth + 1);
      expect(clipped).toBe(false);
    }
  });

  test('should open the bid panel from the bottom', async ({ page }) => {
    await start(page);
    await openTile(page, 18);
    const box = await page.locator('.sheet').boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBeGreaterThanOrEqual(height - 2);
  });

  test('should slide the map to a picked region at the edge', async ({ page }) => {
    await start(page);
    const east = [...KZ_CELLS].sort((a, b) => b.x - a.x)[0]!.tile;
    const scrollable = await page.locator('.world').evaluate((w) => w.scrollWidth > w.clientWidth);
    expect(scrollable).toBe(true);
    await openTile(page, east);
    await expect(async () => {
      const box = await page.locator(`.prop[data-i="${east}"]`).boundingBox();
      const width = page.viewportSize()?.width ?? 0;
      const mid = (box?.x ?? -1) + (box?.width ?? 0) / 2;
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(width);
    }).toPass({ timeout: 5_000 });
  });
});
