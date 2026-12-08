import { expect, test } from '@playwright/test';

test('starts on hover, accepts flight input, and pauses cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/aeroshift/');
  await expect(page.getByRole('heading', { name: 'AERO SHIFT' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'START DELIVERY' })).toBeVisible();
  await page.getByRole('button', { name: 'START DELIVERY' }).click();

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

  await page.getByRole('button', { name: 'START DELIVERY' }).click();
  await page.getByRole('button', { name: 'AEROSHIFT — return to main menu' }).click();
  await expect(page.getByRole('button', { name: 'START DELIVERY' })).toBeVisible();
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
    await expect(page.getByRole('button', { name: 'START DELIVERY' })).toBeVisible();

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

const compactViewports = [
  { name: 'small-phone', width: 320, height: 568 },
  { name: 'portrait-phone', width: 390, height: 844 },
  { name: 'landscape-phone', width: 844, height: 390 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'landscape-tablet', width: 1024, height: 768 },
];

for (const viewport of compactViewports) {
  test(`keeps the powered ${viewport.name} HUD clear of the pilot lane`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/aeroshift/');
    await page.getByRole('button', { name: 'START DELIVERY' }).click();

    // Deterministically render the most crowded HUD state. The pilot and its
    // canvas remain live; only the conditional power-up DOM is fixture-backed.
    await page.evaluate(() => {
      // Keep these paths in sync with Icon.svelte so powered review screenshots
      // exercise the real shield, clock, and lightning presentation.
      const icon = (contents: string) => (
        `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${contents}</svg>`
      );
      const shield = icon('<path d="m12 3 8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z"></path><path d="m8 12 3 3 5-6"></path>');
      const chrono = icon('<circle cx="12" cy="12" r="8"></circle><path d="M12 7v5l4 3M9 2h6"></path>');
      const overdrive = icon('<path d="m13 2-9 12h7l-1 8 10-13h-7Z" fill="currentColor" stroke="none"></path>');
      const powers = document.querySelector('.active-powers');
      if (!powers) throw new Error('Active power rail is missing');
      const combo = document.createElement('div');
      combo.className = 'combo-indicator';
      combo.innerHTML = '<span>FLOW</span> ×4';
      powers.before(combo);
      powers.innerHTML = `
        <div class="active-power shield-power">${shield}<span>AEGIS</span><small>ARMED</small></div>
        <div class="active-power chrono-power">${chrono}<span>CHRONO</span><small>5.8S</small></div>
        <div class="active-power overdrive-power">${overdrive}<span>OVERDRIVE</span><small>4.8S</small></div>`;
      const toast = document.createElement('div');
      toast.className = 'game-toast';
      toast.setAttribute('role', 'status');
      toast.innerHTML = '<span></span>OVERDRIVE · 5S<span></span>';
      document.querySelector('.game-interface')?.appendChild(toast);
    });

    await expect(page.locator('.active-power')).toHaveCount(3);
    await expect(page.locator('.shield-power svg path')).toHaveCount(2);
    await expect(page.locator('.chrono-power svg circle')).toHaveCount(1);
    await expect(page.locator('.overdrive-power svg path')).toHaveCount(1);

    // Let the arrive/toast transitions settle so the measured boxes and the
    // review screenshots show the final HUD, not a mid-fade frame.
    await page.waitForTimeout(320);

    const layout = await page.evaluate(() => {
      type Box = { left: number; right: number; top: number; bottom: number };
      const overlaps = (a: Box, b: Box) => (
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      );
      const scale = innerHeight / 720;
      const worldWidth = innerWidth / scale;
      const pilotX = Math.min(240, Math.max(78, worldWidth * 0.2)) * scale;
      // Conservative horizontal padding covers the scarf, jets, and Aegis ring.
      // Keep this independent of canvas constants so the HUD retains clearance
      // even if the pilot artwork changes slightly.
      const pilotLane = {
        left: pilotX - 90 * scale,
        right: pilotX + 70 * scale,
        top: 0,
        bottom: innerHeight,
      };
      const selectors = [
        '.score-block',
        '.sector-indicator',
        '.combo-indicator',
        '.active-powers',
        '.energy-panel',
        '.pulse-button',
        '.flight-hint',
        '.game-toast',
      ];
      const boxes = selectors.flatMap((selector) => {
        const element = document.querySelector(selector);
        if (!(element instanceof HTMLElement) || element.getClientRects().length === 0) return [];
        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') return [];
        const rect = element.getBoundingClientRect();
        return [{
          selector,
          box: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
          insideViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
        }];
      });
      const topActions = document.querySelector('.top-actions');
      const miniBrand = document.querySelector('.mini-brand');
      const headerCollision = Boolean(
        topActions
        && miniBrand
        && overlaps(topActions.getBoundingClientRect(), miniBrand.getBoundingClientRect()),
      );
      // Only compact header controls are touch targets. Active-power rows and
      // the transient toast are informational and deliberately excluded.
      const topActionTargets = Array.from(
        document.querySelectorAll<HTMLElement>('.top-actions .icon-button'),
      ).filter((element) => element.getClientRects().length > 0).map((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          width: rect.width,
          height: rect.height,
          visible: style.display !== 'none' && style.visibility !== 'hidden',
          insideViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
        };
      });

      return {
        pilotCollisions: boxes.filter(({ box }) => overlaps(box, pilotLane)).map(({ selector }) => selector),
        outsideViewport: boxes.filter(({ insideViewport }) => !insideViewport).map(({ selector }) => selector),
        panelCollisions: boxes.flatMap((a, index) => boxes.slice(index + 1)
          .filter((b) => overlaps(a.box, b.box))
          .map((b) => `${a.selector} / ${b.selector}`)),
        headerCollision,
        topActionTargets,
      };
    });

    await page.screenshot({ path: `test-results/powered-${viewport.name}.png` });
    expect(layout.pilotCollisions).toEqual([]);
    expect(layout.outsideViewport).toEqual([]);
    expect(layout.panelCollisions).toEqual([]);
    expect(layout.headerCollision).toBe(false);
    expect(layout.topActionTargets).toHaveLength(2);
    for (const target of layout.topActionTargets) {
      expect(target).toEqual({
        width: 44,
        height: 44,
        visible: true,
        insideViewport: true,
      });
    }
  });
}

test('game-over focuses retry and instant retry resets the run', async ({ page }) => {
  await page.goto('/aeroshift/');
  await page.getByRole('button', { name: 'START DELIVERY' }).click();
  await page.keyboard.down('Space');
  await page.waitForTimeout(140);
  await page.keyboard.up('Space');

  const dialog = page.getByRole('dialog', { name: 'LIGHT LOST' });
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
  await expect(fallback.getByText('Enable JavaScript and reload to start your delivery.')).toBeVisible();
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
    await page.getByRole('button', { name: 'START DELIVERY' }).tap();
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
