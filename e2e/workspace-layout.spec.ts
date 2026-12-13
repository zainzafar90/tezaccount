import { expect, test } from '@playwright/test';
import { SECTION_PATHS } from '../apps/web/src/app/section-paths.js';
import { attachBrowserErrorGuards, enableModulesForE2e } from './e2e-helpers.js';

test.beforeAll(async ({ request }) => enableModulesForE2e(request));

for (const width of [390, 1440]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test('workspace tables and navigation fit at ' + width + ' in ' + colorScheme, async ({ page }) => {
      test.setTimeout(180_000);
      const guard = attachBrowserErrorGuards(page);

      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme });

      for (const path of [...Object.values(SECTION_PATHS), '/sales/returns?tab=claims']) {
        await test.step(path, async () => {
          await page.goto(path);
          await expect(page.locator('main')).toBeAttached();
          await page.waitForLoadState('networkidle');
          await page.evaluate(() => document.fonts.ready);
          expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(width);
          expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(colorScheme === 'dark');
          const headers = page.locator('thead th:visible');
          const clipped = await headers.evaluateAll(cells => cells.filter(cell =>
            cell.scrollWidth > cell.clientWidth + 1 || cell.clientHeight > 56 ||
            Array.from(cell.querySelectorAll('button, button span')).some(node => node.scrollWidth > node.clientWidth + 1)
          ).map(cell => cell.textContent));

          expect(clipped, path).toEqual([]);
          const sortable = page.locator('th[aria-sort]:visible');
          const widths = () => headers.evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().width));

          if (await sortable.count() && !await page.getByRole('dialog').count()) {
            const before = await widths();
            const first = sortable.first();
            const direction = await first.getAttribute('aria-sort');

            await first.getByRole('button').click();
            await expect(first).not.toHaveAttribute('aria-sort', direction ?? 'none');
            await page.waitForLoadState('networkidle');
            expect(await widths(), path).toEqual(before);
          }
        });
      }

      guard.assertClean();
    });
  }
}
