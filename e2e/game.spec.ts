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
  await expect(page.getByRole('dialog', { name: 'PAUSED' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'RESUME FLIGHT' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('sound control persists and the menu can be restored', async ({ page }) => {
  await page.goto('/aeroshift/');
  await page.getByRole('button', { name: 'Mute sound' }).click();
  await expect(page.getByRole('button', { name: 'Enable sound' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Enable sound' })).toBeVisible();

  await page.getByRole('button', { name: 'INITIATE FLIGHT' }).click();
  await page.getByRole('button', { name: 'Return to main menu' }).click();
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
      };
    });
    expect(layout).toEqual({
      horizontalOverflow: false,
      verticalOverflow: false,
      buttonInsideViewport: true,
    });

    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/${viewport.name}.png` });
  });
}
