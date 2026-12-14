import { expect, test, type Page } from '@playwright/test';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

const SALES = '[data-sidebar-group="sales"]';

async function heightsWhileToggling(page: Page): Promise<{ animated: boolean; mid: number; end: number }> {
  return page.evaluate(async (sel) => {
    const group = document.querySelector(sel);
    const toggle = group?.querySelector('button');
    const panel = group?.querySelector('[data-sidebar-panel]');

    toggle?.click();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const anims = panel?.getAnimations() ?? [];

    if (anims.length === 0) {
      const h = panel?.getBoundingClientRect().height ?? -1;

      return { animated: false, mid: h, end: h };
    }

    for (const anim of anims) {
      anim.pause();
      const rawDur = anim.effect?.getTiming().duration;
      const dur = typeof rawDur === 'number' && rawDur > 0 ? rawDur : 200;

      anim.currentTime = dur * 0.4;
    }

    const mid = panel?.getBoundingClientRect().height ?? -1;

    for (const anim of anims) {
      anim.play();
    }

    await Promise.all(anims.map((anim) => anim.finished.catch(() => undefined)));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    return { animated: true, mid, end: panel?.getBoundingClientRect().height ?? -1 };
  }, SALES);
}

test.describe('Desktop sidebar groups', () => {
  let guard: ReturnType<typeof attachBrowserErrorGuards>;

  test.beforeAll(async ({ request }) => {
    await enableModulesForE2e(request);
  });

  test.beforeEach(async ({ page }) => {
    guard = attachBrowserErrorGuards(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator(SALES)).toBeVisible();
  });

  test.afterEach(() => {
    guard.assertClean();
  });

  test('a group slides open and closed instead of jumping', async ({ page }) => {
    const toggle = page.locator(`${SALES} > button`);

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const opening = await heightsWhileToggling(page);

    expect(opening.animated).toBe(true);
    expect(opening.mid).toBeGreaterThan(0);
    expect(opening.mid).toBeLessThan(opening.end);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const closing = await heightsWhileToggling(page);

    expect(closing.animated).toBe(true);
    expect(closing.mid).toBeGreaterThan(0);
    expect(closing.end).toBe(0);
  });

  test('Tab skips the items of a closed group and reaches them once open', async ({ page }) => {
    const toggle = page.locator(`${SALES} > button`);
    const firstItem = page.locator(`${SALES} [data-sidebar-panel] button`).first();

    await toggle.focus();
    await page.keyboard.press('Tab');
    await expect(firstItem).not.toBeFocused();
    await expect(page.locator('[data-sidebar-group="purchases"] > button')).toBeFocused();

    await toggle.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(firstItem).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(firstItem).toHaveAttribute('aria-current', 'page');
  });

  test('with reduced motion the group opens at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const opening = await heightsWhileToggling(page);

    expect(opening.animated).toBe(false);
    expect(opening.mid).toBe(opening.end);
    expect(opening.end).toBeGreaterThan(0);
  });
});
