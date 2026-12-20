import { expect, test, type Page } from '@playwright/test';

const PRACTICE = '/?practice&bell=12';

async function start(page: Page): Promise<void> {
  await page.goto(PRACTICE);
  await page.getByRole('button', { name: 'Ride' }).click();
}

async function openTile(page: Page, tile: number): Promise<void> {
  await page.locator(`.hex[data-i="${tile}"]`).dispatchEvent('click');
  await expect(page.locator('.sheet')).toBeVisible();
}

async function bid(page: Page, tile: number, chip?: string): Promise<void> {
  await openTile(page, tile);
  if (chip) await page.locator('.sheet .chip', { hasText: chip }).click();
  await page.getByRole('button', { name: /Place bid/ }).click();
  await expect(page.locator('.sheet h2')).toHaveText(/Your bid is in/i, { timeout: 20_000 });
}

async function waitForBell(page: Page, resolved: number): Promise<void> {
  await expect(page.locator('.bell .cap')).toHaveText(new RegExp(`until bell ${resolved + 1} of|holds the steppe`), { timeout: 40_000 });
}

test.describe('practice round', () => {
  test('should ask for a first click with a prompt and a moving board', async ({ page }) => {
    await start(page);
    await expect(page.locator('.pouches .cta')).toHaveText(/tile to place your bid/);
    await expect(page.locator('.stage')).toHaveClass(/invite/);
  });

  test('should keep only the default look', async ({ page }) => {
    await start(page);
    await expect(page.locator('.theme-dot')).toHaveCount(0);
  });

  test('should offer round bid amounts', async ({ page }) => {
    await start(page);
    await openTile(page, 0);
    await expect(page.locator('.sheet .chip[data-zats]')).toHaveText(['0.001', '0.002', '0.005']);
  });

  test('should refuse a bid below the minimum', async ({ page }) => {
    await start(page);
    await openTile(page, 0);
    await page.getByLabel('Other amount').fill('0.0001');
    await page.getByRole('button', { name: /Place bid/ }).click();
    await expect(page.locator('.sheet .err')).toHaveText(/smallest bid is 0.001/);
  });

  test('should show every bid of mine as one player called You', async ({ page }) => {
    await start(page);
    await bid(page, 0, '0.005');
    await waitForBell(page, 1);
    await page.locator('.sheet [data-act="close"]').first().click();
    await bid(page, 36, '0.005');
    await waitForBell(page, 2);
    await expect(page.locator('.banners li.me')).toHaveCount(1);
    await expect(page.locator('.banners li.me .nm')).toHaveText(/^You/);
  });

  test('should call a tile I hold mine', async ({ page }) => {
    await start(page);
    await bid(page, 0, '0.005');
    await waitForBell(page, 1);
    await expect(page.locator('.toast')).toHaveText(/You hold/, { timeout: 10_000 });
    await openTile(page, 0);
    await expect(page.locator('.sheet .who')).toHaveText(/You hold it/);
    await expect(page.locator('.sheet .hint')).toHaveText(/make it stronger/);
  });

  test('should end with a podium and a way to play again', async ({ page }) => {
    await start(page);
    await bid(page, 0, '0.005');
    await expect(page.locator('.final')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('.final')).toContainText('You');
    await page.getByRole('button', { name: 'See the map' }).click();
    await expect(page.getByRole('link', { name: 'Play again' })).toBeVisible();
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone only');

  test('should fit the screen without sideways scroll', async ({ page }) => {
    await start(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('should show every banner name in full', async ({ page }) => {
    await start(page);
    await bid(page, 0, '0.005');
    await waitForBell(page, 1);
    await page.locator('.sheet [data-act="close"]').first().click();
    const width = page.viewportSize()?.width ?? 0;
    for (const row of await page.locator('.banners li').all()) {
      const box = await row.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= width).toBeTruthy();
    }
  });

  test('should open the bid panel from the bottom', async ({ page }) => {
    await start(page);
    await openTile(page, 18);
    const box = await page.locator('.sheet').boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBeGreaterThanOrEqual(height - 2);
  });
});
