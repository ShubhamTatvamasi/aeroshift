import { expect, test } from '@playwright/test';

test('starts on hover, accepts flight input, and pauses cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/aeroshift/');
  await expect(page.getByRole('heading', { name: 'AERO SHIFT' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'INITIATE FLIGHT' })).toBeVisible();
  await page.getByRole('button', { name: 'INITIATE FLIGHT' }).click();

  await page.waitForTimeout(350);
  await expect(page.locator('.score-block > strong')).toHaveText('000000');
  await page.keyboard.down('Space');
  await page.waitForTimeout(180);
  await page.keyboard.up('Space');
  await expect.poll(async () => page.locator('.score-block > strong').textContent()).not.toBe('000000');

  await page.getByRole('button', { name: 'Pause flight' }).click();
  const pauseDialog = page.getByRole('dialog', { name: 'PAUSED' });
  await expect(pauseDialog).toBeVisible();
  await expect(pauseDialog.getByRole('button', { name: 'RESUME FLIGHT' })).toBeFocused();
  await expect(page.locator('.topbar')).toHaveAttribute('inert', '');

  await page.keyboard.press('Shift+Tab');
  await expect(pauseDialog.getByRole('button', { name: 'MAIN MENU' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(pauseDialog.getByRole('button', { name: 'RESUME FLIGHT' })).toBeFocused();
  await pauseDialog.getByRole('button', { name: 'RESUME FLIGHT' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('sound control persists and the menu can be restored', async ({ page }) => {
  await page.goto('/aeroshift/');
  await page.getByRole('button', { name: 'Mute sound' }).click();
  await expect(page.getByRole('button', { name: 'Enable sound' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Enable sound' })).toBeVisible();

  await page.getByRole('button', { name: 'INITIATE FLIGHT' }).click();
  await page.getByRole('button', { name: 'AEROSHIFT — return to main menu' }).click();
  await expect(page.getByRole('button', { name: 'INITIATE FLIGHT' })).toBeVisible();
});

for (const viewport of [
  { name: 'portrait-phone', width: 390, height: 844 },
  { name: 'small-phone', width: 360, height: 640 },
  { name: 'landscape-phone', width: 844, height: 390 },
  { name: 'tablet', width: 768, height: 1024 },
]) {
  test(`fits the ${viewport.name} viewport`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/aeroshift/');
    await expect(page.getByRole('button', { name: 'INITIATE FLIGHT' })).toBeVisible();

    const layout = await page.evaluate(() => {
      const button = document.querySelector('.primary-button')?.getBoundingClientRect();
      return {
        horizontalOverflow: document.body.scrollWidth > innerWidth,
        verticalOverflow: document.body.scrollHeight > innerHeight,
        buttonInsideViewport: Boolean(
          button && button.left >= 0 && button.right <= innerWidth && button.top >= 0 && button.bottom <= innerHeight,
        ),
        visiblePanelsInsideViewport: ['.power-dock', '.top-actions', '.mini-brand'].every((selector) => {
          const element = document.querySelector(selector);
          if (!element || element.getClientRects().length === 0) return true;
          const rect = element.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
        }),
      };
    });
    expect(layout).toEqual({
      horizontalOverflow: false,
      verticalOverflow: false,
      buttonInsideViewport: true,
      visiblePanelsInsideViewport: true,
    });

    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/${viewport.name}.png` });
  });
}

test('game-over focuses retry and instant retry resets the run', async ({ page }) => {
  await page.goto('/aeroshift/');
  await page.getByRole('button', { name: 'INITIATE FLIGHT' }).click();
  await page.keyboard.down('Space');
  await page.waitForTimeout(140);
  await page.keyboard.up('Space');

  const dialog = page.getByRole('dialog', { name: 'SIGNAL LOST' });
  await expect(dialog).toBeVisible({ timeout: 6_000 });
  const retry = dialog.getByRole('button', { name: 'FLY AGAIN' });
  await expect(retry).toBeFocused();
  await retry.click();
  await expect(page.locator('.score-block > strong')).toHaveText('000000');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the no-JavaScript fallback visibly replaces the disabled game', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:4324/aeroshift/');

  const fallback = page.locator('.noscript-fallback');
  await expect(fallback).toBeVisible();
  await expect(fallback.getByText('Enable JavaScript and reload to start your flight.')).toBeVisible();
  const topElement = await page.evaluate(() => {
    const element = document.querySelector('.noscript-fallback');
    if (!element) return '';
    const rect = element.getBoundingClientRect();
    return document.elementFromPoint(rect.width / 2, rect.height / 2)?.closest('.noscript-fallback')?.className ?? '';
  });
  expect(topElement).toContain('noscript-fallback');
  await context.close();
});

test.describe('mobile touch input', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });

  test('holds and releases flight through the real touch pipeline', async ({ page }) => {
    await page.goto('/aeroshift/');
    await page.getByRole('button', { name: 'INITIATE FLIGHT' }).tap();
    const canvas = page.locator('canvas');
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error('Canvas has no layout bounds');

    const client = await page.context().newCDPSession(page);
    const touchPoint = {
      x: Math.round(bounds.x + bounds.width * 0.5),
      y: Math.round(bounds.y + bounds.height * 0.55),
      id: 1,
    };
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [touchPoint],
    });
    await page.waitForTimeout(220);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });

    await expect.poll(async () => page.locator('.score-block > strong').textContent()).not.toBe('000000');
    await expect(page.locator('.pulse-button')).toBeInViewport();
  });
});
