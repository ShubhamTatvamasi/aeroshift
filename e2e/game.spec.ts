import { expect, test, type Page } from '@playwright/test';
import type { AeroShiftTestDriver } from '../src/game/test-driver';

declare global {
  interface Window {
    __AEROSHIFT_TEST__?: AeroShiftTestDriver;
  }
}

async function startDrivenGame(page: Page, viewport = { width: 1280, height: 800 }) {
  await page.setViewportSize(viewport);
  await page.goto('/aeroshift/?e2e=1');
  await page.waitForFunction(() => typeof window.__AEROSHIFT_TEST__?.freeze === 'function');
  await page.getByRole('button', { name: 'START DELIVERY' }).click();
  await page.evaluate(() => {
    const driver = window.__AEROSHIFT_TEST__;
    if (!driver) throw new Error('Local real-engine test driver is unavailable');
    driver.freeze();
  });
}

async function crowdRealHud(page: Page) {
  await page.evaluate(() => {
    const driver = window.__AEROSHIFT_TEST__;
    if (!driver) throw new Error('Local real-engine test driver is unavailable');
    driver.collect('shield');
    driver.collect('chrono');
    driver.collect('overdrive');
    driver.collect('shard');
    driver.collect('shard');
    driver.setCombo(4);
  });

  await expect(page.locator('.active-power')).toHaveCount(3);
  await expect(page.locator('.shield-power')).toHaveAttribute('aria-label', 'Aegis shield armed, absorbs one impact');
  await expect(page.locator('.chrono-power')).toHaveAttribute('aria-label', 'Chrono field, 6.0 seconds remaining');
  await expect(page.locator('.overdrive-power')).toHaveAttribute('aria-label', 'Overdrive, 5.0 seconds remaining');
  await expect(page.locator('.shield-power svg path')).toHaveCount(2);
  await expect(page.locator('.chrono-power svg circle')).toHaveCount(1);
  await expect(page.locator('.overdrive-power svg path')).toHaveCount(1);
  await expect(page.locator('.combo-indicator')).toContainText('×4');
  await expect(page.locator('.pulse-button')).toBeEnabled();
  await expect(page.locator('.pulse-button')).toHaveAttribute('aria-label', 'Discharge EMP pulse');
}

test('starts on hover, accepts flight input, and pauses cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/aeroshift/');
  expect(await page.evaluate(() => window.__AEROSHIFT_TEST__)).toBeUndefined();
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
  { name: 'phone-320x568', width: 320, height: 568 },
  { name: 'phone-390x844', width: 390, height: 844 },
  { name: 'landscape-844x390', width: 844, height: 390 },
  { name: 'short-landscape-568x320', width: 568, height: 320 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'tablet-1024x768', width: 1024, height: 768 },
];

for (const viewport of compactViewports) {
  test(`keeps the real powered ${viewport.name} HUD compact and live`, async ({ page }) => {
    await startDrivenGame(page, viewport);
    await crowdRealHud(page);
    await expect(page.locator('.toast-message-compact')).toHaveText('OVERDRIVE');
    await expect(page.locator('.energy-panel')).toBeHidden();

    // Let only the CSS arrive transitions settle. Engine time is frozen by the
    // local driver, so these are real snapshots rather than a moving fixture.
    await page.waitForTimeout(320);

    const layout = await page.evaluate(() => {
      type Box = { left: number; right: number; top: number; bottom: number };
      const overlaps = (a: Box, b: Box) => (
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      );
      const scale = innerHeight / 720;
      const worldWidth = innerWidth / scale;
      const pilotX = Math.min(240, Math.max(78, worldWidth * 0.2)) * scale;
      const pilotLane = {
        left: pilotX - 90 * scale,
        right: pilotX + 70 * scale,
        top: 0,
        bottom: innerHeight,
      };
      const centralActionLane = {
        left: 0,
        right: innerWidth * 0.4,
        top: 64,
        bottom: innerHeight,
      };
      const selectors = [
        '.score-block',
        '.combo-indicator',
        '.active-powers',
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
          area: rect.width * rect.height,
          box: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
          insideViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
        }];
      });
      const badges = Array.from(document.querySelectorAll<HTMLElement>('.active-power')).map((element) => {
        const rect = element.getBoundingClientRect();
        const timer = element.querySelector('small');
        return {
          className: element.className,
          width: rect.width,
          height: rect.height,
          timerFontSize: timer ? Number.parseFloat(getComputedStyle(timer).fontSize) : 0,
          textOverflows: element.scrollWidth > Math.ceil(rect.width) || element.scrollHeight > Math.ceil(rect.height),
          insideViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
        };
      });
      const rail = document.querySelector('.active-powers')?.getBoundingClientRect();
      const topActions = document.querySelector('.top-actions');
      const miniBrand = document.querySelector('.mini-brand');
      const headerCollision = Boolean(
        topActions
        && miniBrand
        && overlaps(topActions.getBoundingClientRect(), miniBrand.getBoundingClientRect()),
      );
      const headerBoxes = [topActions, miniBrand].flatMap((element) => {
        if (!(element instanceof HTMLElement) || element.getClientRects().length === 0) return [];
        const rect = element.getBoundingClientRect();
        return [{ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }];
      });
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
      const pulse = document.querySelector('.pulse-button');
      const pulseRect = pulse?.getBoundingClientRect();
      const toast = boxes.find(({ selector }) => selector === '.game-toast');
      const energyPanel = document.querySelector('.energy-panel');

      return {
        pilotCollisions: boxes.filter(({ box }) => overlaps(box, pilotLane)).map(({ selector }) => selector),
        centralActionCollisions: boxes.filter(({ box }) => overlaps(box, centralActionLane)).map(({ selector }) => selector),
        outsideViewport: boxes.filter(({ insideViewport }) => !insideViewport).map(({ selector }) => selector),
        panelCollisions: boxes.flatMap((a, index) => boxes.slice(index + 1)
          .filter((b) => overlaps(a.box, b.box))
          .map((b) => `${a.selector} / ${b.selector}`)),
        headerPanelCollisions: boxes.flatMap(({ selector, box }) => headerBoxes
          .filter((headerBox) => overlaps(box, headerBox))
          .map(() => selector)),
        headerCollision,
        topActionTargets,
        badges,
        activePowerCoverage: rail ? rail.width * rail.height / (innerWidth * innerHeight) * 100 : 100,
        combinedCoverage: boxes.reduce((total, { area }) => total + area, 0) / (innerWidth * innerHeight) * 100,
        toastHeight: toast ? toast.box.bottom - toast.box.top : 0,
        energyPanelVisible: energyPanel?.getClientRects().length !== 0,
        empTarget: pulseRect ? {
          width: pulseRect.width,
          height: pulseRect.height,
          disabled: pulse instanceof HTMLButtonElement && pulse.disabled,
          insideViewport: pulseRect.left >= 0 && pulseRect.right <= innerWidth && pulseRect.top >= 0 && pulseRect.bottom <= innerHeight,
        } : null,
        horizontalOverflow: document.body.scrollWidth > innerWidth,
        verticalOverflow: document.body.scrollHeight > innerHeight,
      };
    });

    await page.screenshot({ path: `test-results/powered-${viewport.name}.png` });
    console.info(
      `[${viewport.name}] badges=${layout.badges.map(({ width, height }) => `${width}x${height}`).join(',')} `
      + `power-rail=${layout.activePowerCoverage.toFixed(3)}% combined-status=${layout.combinedCoverage.toFixed(3)}%`,
    );

    expect(layout.pilotCollisions).toEqual([]);
    expect(layout.centralActionCollisions).toEqual([]);
    expect(layout.outsideViewport).toEqual([]);
    expect(layout.panelCollisions).toEqual([]);
    expect(layout.headerPanelCollisions).toEqual([]);
    expect(layout.headerCollision).toBe(false);
    expect(layout.horizontalOverflow).toBe(false);
    expect(layout.verticalOverflow).toBe(false);
    expect(layout.energyPanelVisible).toBe(false);
    expect(layout.activePowerCoverage).toBeLessThanOrEqual(3.5);
    expect(layout.combinedCoverage).toBeLessThanOrEqual(12);
    expect(layout.toastHeight).toBeGreaterThan(0);
    expect(layout.toastHeight).toBeLessThanOrEqual(48);
    expect(layout.badges).toHaveLength(3);
    for (const badge of layout.badges) {
      expect(badge.width).toBeGreaterThanOrEqual(36);
      expect(badge.height).toBeGreaterThanOrEqual(36);
      expect(badge.width).toBeLessThanOrEqual(44);
      expect(badge.height).toBeLessThanOrEqual(44);
      expect(badge.textOverflows).toBe(false);
      expect(badge.insideViewport).toBe(true);
      expect(badge.timerFontSize).toBeGreaterThanOrEqual(8);
    }
    expect(layout.topActionTargets).toHaveLength(2);
    for (const target of layout.topActionTargets) {
      expect(target).toEqual({
        width: 44,
        height: 44,
        visible: true,
        insideViewport: true,
      });
    }
    expect(layout.empTarget).not.toBeNull();
    expect(layout.empTarget?.width).toBeGreaterThanOrEqual(60);
    expect(layout.empTarget?.height).toBeGreaterThanOrEqual(60);
    expect(layout.empTarget?.disabled).toBe(false);
    expect(layout.empTarget?.insideViewport).toBe(true);

    const chronoBefore = await page.locator('.chrono-power small').textContent();
    const overdriveBefore = await page.locator('.overdrive-power small').textContent();
    await page.evaluate(() => window.__AEROSHIFT_TEST__?.advance(0.75));
    await expect(page.locator('.chrono-power small')).not.toHaveText(chronoBefore ?? '');
    await expect(page.locator('.overdrive-power small')).not.toHaveText(overdriveBefore ?? '');

    await page.evaluate(() => window.__AEROSHIFT_TEST__?.advance(4.5));
    await expect(page.locator('.overdrive-power')).toHaveCount(0);
    await expect(page.locator('.chrono-power')).toHaveCount(1);
    const chronoRemaining = Number.parseFloat(await page.locator('.chrono-power small').textContent() ?? '0');
    expect(chronoRemaining).toBeGreaterThan(0);
    expect(chronoRemaining).toBeLessThan(1);
    await expect(page.locator('.game-toast')).toHaveCount(0);

    await page.evaluate(() => window.__AEROSHIFT_TEST__?.advance(1));
    await expect(page.locator('.chrono-power')).toHaveCount(0);
    await expect(page.locator('.shield-power')).toHaveCount(1);
    await expect(page.locator('.shield-power')).toHaveAttribute('aria-label', 'Aegis shield armed, absorbs one impact');
  });
}

test('announces only the compact toast message on mobile', async ({ page }) => {
  await startDrivenGame(page, { width: 390, height: 844 });
  await crowdRealHud(page);
  const toast = page.locator('.game-toast');
  await expect(toast).toHaveAttribute('aria-live', 'polite');
  await expect(toast).not.toHaveAttribute('aria-label');
  await expect(toast.locator('.toast-message:visible')).toHaveCount(1);
  await expect(toast).toMatchAriaSnapshot('- status: OVERDRIVE');
  expect(await toast.evaluate((element) => element.innerText)).toBe('OVERDRIVE');
  for (const rule of await toast.locator('.toast-rule').all()) {
    await expect(rule).toHaveAttribute('aria-hidden', 'true');
  }
});

test('announces the full desktop toast without an overriding label', async ({ page }) => {
  await startDrivenGame(page);
  await crowdRealHud(page);
  const toast = page.locator('.game-toast');
  await expect(toast).toHaveAttribute('aria-live', 'polite');
  await expect(toast).not.toHaveAttribute('aria-label');
  await expect(toast.locator('.toast-message:visible')).toHaveCount(1);
  await expect(toast).toMatchAriaSnapshot('- status: OVERDRIVE · 5S');
  expect(await toast.evaluate((element) => element.innerText)).toBe('OVERDRIVE · 5S');
  for (const rule of await toast.locator('.toast-rule').all()) {
    await expect(rule).toHaveAttribute('aria-hidden', 'true');
  }
});

test('preserves the desktop powered HUD geometry and evidence', async ({ page }) => {
  await startDrivenGame(page);
  await crowdRealHud(page);
  await expect(page.locator('.energy-panel')).toBeVisible();
  await expect(page.locator('.toast-message-full')).toHaveText('OVERDRIVE · 5S');
  await expect(page.locator('.toast-message-compact')).toBeHidden();
  await page.waitForTimeout(320);

  const desktop = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      return element.getBoundingClientRect();
    };
    const score = rect('.score-block');
    const combo = rect('.combo-indicator');
    const powers = rect('.active-powers');
    const energy = rect('.energy-panel');
    const pulse = rect('.pulse-button');
    return {
      flightStatusDisplay: getComputedStyle(document.querySelector('.flight-status')!).display,
      scoreLeft: score.left,
      scoreTop: score.top,
      comboLeft: combo.left,
      comboTop: combo.top,
      powersLeft: powers.left,
      powersTop: powers.top,
      powerDirection: getComputedStyle(document.querySelector('.active-powers')!).flexDirection,
      badgeWidths: Array.from(document.querySelectorAll('.active-power')).map((badge) => badge.getBoundingClientRect().width),
      powerNamesVisible: Array.from(document.querySelectorAll('.power-name')).every((name) => name.getClientRects().length > 0),
      energyLeft: energy.left,
      energyWidth: energy.width,
      energyBottomClearance: innerHeight - energy.bottom,
      pulseWidth: pulse.width,
      pulseHeight: pulse.height,
      pulseRightClearance: innerWidth - pulse.right,
      pulseBottomClearance: innerHeight - pulse.bottom,
      sectorVisible: document.querySelector('.sector-indicator')?.getClientRects().length !== 0,
    };
  });

  await page.screenshot({ path: 'test-results/powered-desktop-1280x800.png' });
  expect(desktop.flightStatusDisplay).toBe('contents');
  expect(desktop.scoreLeft).toBe(33);
  expect(desktop.scoreTop).toBe(91);
  expect(desktop.comboLeft).toBe(33);
  expect(desktop.comboTop).toBe(175);
  expect(desktop.powersLeft).toBe(33);
  expect(desktop.powersTop).toBe(215);
  expect(desktop.powerDirection).toBe('column');
  expect(desktop.badgeWidths).toEqual([160, 160, 160]);
  expect(desktop.powerNamesVisible).toBe(true);
  expect(desktop.energyLeft).toBe(33);
  expect(desktop.energyWidth).toBe(220);
  expect(desktop.energyBottomClearance).toBe(32);
  expect(desktop.pulseWidth).toBe(86);
  expect(desktop.pulseHeight).toBe(86);
  expect(desktop.pulseRightClearance).toBe(31);
  expect(desktop.pulseBottomClearance).toBe(25);
  expect(desktop.sectorVisible).toBe(true);
});

test('keeps real EMP disabled, ready, and activation states on a compact screen', async ({ page }) => {
  await startDrivenGame(page, { width: 390, height: 844 });
  const pulse = page.locator('.pulse-button');
  await expect(pulse).toBeDisabled();
  await expect(pulse).toHaveAttribute('aria-label', 'EMP charge 0%');
  await expect(page.locator('.energy-panel')).toBeHidden();

  await crowdRealHud(page);
  await expect(pulse.locator('strong')).toHaveText('PULSE');
  await expect(pulse.locator('small')).toHaveText('READY');
  await pulse.click();
  await expect(pulse).toBeDisabled();
  await expect(pulse).toHaveAttribute('aria-label', 'EMP charge 0%');
  await expect(pulse.locator('strong')).toHaveText('0%');
  await expect(pulse.locator('small')).toHaveText('CHARGING');
  await expect(page.locator('.toast-message-compact')).toHaveText('EMP DISCHARGED');
});

for (const safeCase of [
  {
    name: 'portrait',
    viewport: { width: 390, height: 844 },
    insets: { top: 32, right: 16, bottom: 24, left: 16 },
  },
  {
    name: 'landscape',
    viewport: { width: 844, height: 390 },
    insets: { top: 0, right: 44, bottom: 21, left: 44 },
  },
]) {
  test(`respects ${safeCase.name} safe-area insets around the real powered HUD`, async ({ page }) => {
    await page.setViewportSize(safeCase.viewport);
    const client = await page.context().newCDPSession(page);
    let supported = true;
    try {
      await client.send('Emulation.setSafeAreaInsetsOverride', { insets: safeCase.insets });
    } catch {
      supported = false;
    }

    if (!supported) {
      await page.goto('/aeroshift/');
      const cssCoverage = await page.evaluate(() => {
        const css = Array.from(document.styleSheets).flatMap((sheet) => {
          try {
            return Array.from(sheet.cssRules).map((rule) => rule.cssText);
          } catch {
            return [];
          }
        }).join('\n');
        return {
          dynamicHeight: CSS.supports('height', '100dvh'),
          allInsets: ['top', 'right', 'bottom', 'left'].every((edge) => css.includes(`env(safe-area-inset-${edge})`)),
        };
      });
      expect(cssCoverage).toEqual({ dynamicHeight: true, allInsets: true });
      console.info(`[${safeCase.name}] Chromium safe-area override unavailable; CSS coverage verified instead`);
      return;
    }

    await startDrivenGame(page, safeCase.viewport);
    await crowdRealHud(page);
    await page.waitForTimeout(320);
    const safeLayout = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);';
      document.body.append(probe);
      const probeStyle = getComputedStyle(probe);
      const environment = {
        top: Number.parseFloat(probeStyle.paddingTop),
        right: Number.parseFloat(probeStyle.paddingRight),
        bottom: Number.parseFloat(probeStyle.paddingBottom),
        left: Number.parseFloat(probeStyle.paddingLeft),
      };
      probe.remove();
      const topbarStyle = getComputedStyle(document.querySelector('.topbar')!);
      const selectors = ['.mini-brand', '.top-actions', '.flight-status', '.game-toast', '.pulse-button', '.flight-hint'];
      const boxes = selectors.flatMap((selector) => {
        const element = document.querySelector(selector);
        if (!(element instanceof HTMLElement) || element.getClientRects().length === 0) return [];
        const rect = element.getBoundingClientRect();
        return [{
          selector,
          insideSafeArea: rect.left >= environment.left
            && rect.right <= innerWidth - environment.right
            && rect.top >= environment.top
            && rect.bottom <= innerHeight - environment.bottom,
        }];
      });
      const pulse = document.querySelector('.pulse-button')!.getBoundingClientRect();
      return {
        environment,
        topbarPadding: {
          top: Number.parseFloat(topbarStyle.paddingTop),
          right: Number.parseFloat(topbarStyle.paddingRight),
          left: Number.parseFloat(topbarStyle.paddingLeft),
        },
        outsideSafeArea: boxes.filter(({ insideSafeArea }) => !insideSafeArea).map(({ selector }) => selector),
        pulseRightClearance: innerWidth - pulse.right,
        pulseBottomClearance: innerHeight - pulse.bottom,
      };
    });

    await page.screenshot({ path: `test-results/powered-safe-area-${safeCase.name}.png` });
    console.info(`[${safeCase.name}] Chromium safe-area override verified: ${JSON.stringify(safeLayout.environment)}`);
    expect(safeLayout.environment).toEqual(safeCase.insets);
    expect(safeLayout.topbarPadding.top).toBe(safeCase.insets.top + (safeCase.name === 'landscape' ? 8 : 12));
    expect(safeLayout.topbarPadding.right).toBe(safeCase.insets.right + 12);
    expect(safeLayout.topbarPadding.left).toBe(safeCase.insets.left + 12);
    expect(safeLayout.outsideSafeArea).toEqual([]);
    expect(safeLayout.pulseRightClearance).toBeGreaterThanOrEqual(safeCase.insets.right + 8);
    expect(safeLayout.pulseBottomClearance).toBeGreaterThanOrEqual(safeCase.insets.bottom + 8);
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
